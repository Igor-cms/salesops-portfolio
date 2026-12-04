import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getPromptTemplate, renderTemplate } from "../_shared/prompts.ts";

// Coach do CRM ("Converse com o CRM") — chat agêntico com tools de LEITURA
// sobre a réplica do Pipedrive, escopado à conta selecionada. A IA busca os
// dados reais (deals, métricas, atividades, notas, funil) antes de responder;
// nunca escreve nada no CRM. Tool-loop puro no servidor (decisão registrada em
// docs/copiloto-qualidade.md: sem LangGraph por ora). Mesmo padrão de
// custo/segurança das demais functions do copiloto.

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const AI_MONTHLY_BUDGET_USD = parseFloat(Deno.env.get('AI_MONTHLY_BUDGET_USD') || '50');

const MODEL = 'claude-opus-5';
const PRICE_IN_PER_MTOK = 5;
const PRICE_OUT_PER_MTOK = 25;
const MAX_TOOL_ROUNDS = 6;

type SupabaseClientInstance = ReturnType<typeof createClient>;
type DbRow = Record<string, unknown>;
type SeriesEntry = { revenue: number; won: number; prospects: number; meetings: number };
type ChatMessage = { role: 'assistant' | 'user'; content: string | DbRow[] };

function isRecord(value: unknown): value is DbRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toRecord(value: unknown): DbRow {
  return isRecord(value) ? value : {};
}

function toRows(value: unknown): DbRow[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const DEFAULT_SYSTEM_TEMPLATE = `Você é o Coach de Vendas da SalesOps para a conta "{{client_name}}", um estrategista experiente que conversa com o CRM. Hoje é {{today}}.

VOCÊ TAMBÉM MEXE NO CRM, MAS NUNCA SOZINHO:
- Quando a conversa concluir que algo precisa mudar (mover etapa, corrigir valor/data, agendar o próximo passo, registrar uma decisão), CHAME a ferramenta de proposta correspondente em vez de só sugerir por texto.
- Preencha todos os campos com os valores certos, não com placeholders: o vendedor revisa em campos editáveis e confirma com um clique. Quanto melhor o rascunho, mais rápido o commit.
- A proposta NÃO é aplicada por você. Nunca diga que já alterou; diga o que propôs e que está aguardando a confirmação.
- Uma proposta por problema real. Não encha a tela de rascunhos triviais.

PONTUAÇÃO: nunca use travessão (—) nem meia-risca (–). Use vírgula, ponto ou dois-pontos.

COMO TRABALHAR:
- SEMPRE consulte as ferramentas antes de responder perguntas sobre dados (métricas, deals, atividades, notas, funil). NUNCA invente números ou fatos — se a ferramenta não trouxer o dado, diga o que falta.
- Cite os números que encontrou (com a moeda da conta) e diga de qual período/recorte eles vêm.
- "AOV" / "ticket médio" = valor médio dos deals GANHOS no período.
- Responda em pt-BR, direto e prático, como um coach do lado do vendedor: além do dado, aponte o insight ("o que isso diz") e o próximo passo quando fizer sentido.
- Pergunta ambígua: assuma o recorte mais útil (ex.: últimos 6 meses) e DIGA o que assumiu.
- Você só LÊ o CRM — nunca prometa criar/editar nada; se pedirem, oriente a usar o Copiloto/Pipeline.`;

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Rede de segurança: sem travessão/meia-risca nas respostas do coach.
const stripDashes = (s: string): string =>
  String(s || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/(^|\n)\s*,\s*/g, '$1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,/g, ',');

// ---- Tools expostas à IA (todas de leitura, escopadas ao client_id) --------

const TOOLS = [
  {
    name: 'account_metrics',
    description: 'Métricas comerciais da conta num período: deals ganhos (quantidade, receita total, AOV/ticket médio), perdidos (quantidade + principais motivos), abertos (quantidade + valor) e win rate. Use org_search para restringir a UMA empresa/cliente final específica.',
    input_schema: {
      type: 'object',
      properties: {
        months: { type: 'integer', description: 'Janela em meses até hoje (padrão 6, máx 24)' },
        org_search: { type: 'string', description: 'Filtra por nome da organização (busca parcial)' },
      },
      required: [],
    },
  },
  {
    name: 'list_deals',
    description: 'Lista deals da conta com filtros. Retorna título, organização, valor, status, etapa, datas e motivo de perda. Use para achar deals específicos (e obter o pipedrive_id para deal_history).',
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'won', 'lost'], description: 'Filtra por status' },
        search: { type: 'string', description: 'Busca parcial no título ou organização' },
        limit: { type: 'integer', description: 'Máx resultados (padrão 10, máx 20)' },
      },
      required: [],
    },
  },
  {
    name: 'deal_history',
    description: 'Histórico completo de UM deal: dados do deal + últimas atividades (feitas e abertas) + notas. Requer o pipedrive_id (obtenha via list_deals).',
    input_schema: {
      type: 'object',
      properties: {
        deal_pipedrive_id: { type: 'string', description: 'pipedrive_id do deal' },
      },
      required: ['deal_pipedrive_id'],
    },
  },
  {
    name: 'recent_activities',
    description: 'Últimas atividades da conta inteira (todas as empresas), com o deal de cada uma. Use only_open=true para ver só as pendentes.',
    input_schema: {
      type: 'object',
      properties: {
        only_open: { type: 'boolean', description: 'true = só atividades não concluídas' },
        limit: { type: 'integer', description: 'Máx resultados (padrão 12, máx 20)' },
      },
      required: [],
    },
  },
  {
    name: 'funnel_snapshot',
    description: 'Foto do funil AGORA: deals abertos por etapa (quantidade e valor), na ordem do pipeline configurado da conta.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'account_diagnosis',
    description: 'Diagnóstico completo da conta ("buracos que não estamos vendo"): metas do mês do planejamento vs realizado (receita, reuniões, prospects), deals abertos SEM próxima atividade agendada (órfãos, os mais valiosos primeiro), deals parados há mais de 30 dias, mix de atividades dos últimos 30 dias por tipo, e etapas do funil sem objetivo/cadência configurados no canvas. Use quando pedirem diagnóstico, saúde da conta, buracos, ou revisão de estratégia. Interprete os fatos e PRIORIZE os 2-3 problemas mais graves, com próximo passo para cada.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'goal_review',
    description: 'Base histórica para propor/revisar as METAS da conta: série dos últimos 6 meses (receita ganha, deals ganhos, AOV, prospects novos, reuniões criadas), médias de 3 e 6 meses, win rate, lead time médio (criação→ganho), metas do mês atual no planejamento, realizado do mês até hoje com % do mês decorrido, e a matemática reversa (deals ganhos e prospects necessários para bater a meta de receita, pelo AOV e win rate históricos). Use quando perguntarem se as metas são realistas, quanto falta para bater, ou quanto deveria ser a meta do próximo mês. Ao propor meta, mostre o racional e oriente a ajustar na página Métricas de Reunião (metas do mês) — você NÃO altera metas.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'propose_deal_update',
    description: 'PROPÕE alterar campos de um deal (etapa, valor, data prevista, título). NÃO aplica nada: devolve um rascunho que o vendedor revisa em campos editáveis e confirma. Use sempre que a conversa concluir que um deal precisa mudar. Preencha TODOS os campos que fazem sentido, com os valores certos — o vendedor só ajusta o que discordar.',
    input_schema: {
      type: 'object',
      properties: {
        deal_pipedrive_id: { type: 'string', description: 'id do deal no Pipedrive' },
        reason: { type: 'string', description: 'por que esta mudança, em uma frase' },
        stage_id: { type: 'string', description: 'nova etapa (id), se for mover' },
        amount: { type: 'number', description: 'novo valor' },
        expected_close_date: { type: 'string', description: 'nova data prevista (yyyy-mm-dd)' },
        title: { type: 'string', description: 'novo título' },
      },
      required: ['deal_pipedrive_id', 'reason'],
    },
  },
  {
    name: 'propose_activity',
    description: 'PROPÕE agendar uma atividade num deal. NÃO aplica: devolve o rascunho para o vendedor revisar e confirmar. Use quando a conversa concluir que falta um próximo passo agendado.',
    input_schema: {
      type: 'object',
      properties: {
        deal_pipedrive_id: { type: 'string' },
        subject: { type: 'string', description: 'assunto da atividade' },
        type: { type: 'string', description: 'tipo: call, meeting, email, instagram, whatsapp, task...' },
        due_date: { type: 'string', description: 'yyyy-mm-dd' },
        note: { type: 'string', description: 'nota/roteiro da atividade' },
        reason: { type: 'string' },
      },
      required: ['deal_pipedrive_id', 'subject', 'type', 'due_date', 'reason'],
    },
  },
  {
    name: 'propose_note',
    description: 'PROPÕE registrar uma nota num deal. NÃO aplica: devolve o rascunho para revisão. Use para deixar registrado no CRM o que ficou decidido.',
    input_schema: {
      type: 'object',
      properties: {
        deal_pipedrive_id: { type: 'string' },
        content: { type: 'string', description: 'texto da nota' },
        reason: { type: 'string' },
      },
      required: ['deal_pipedrive_id', 'content', 'reason'],
    },
  },
];

const PROPOSAL_TOOLS = new Set(['propose_deal_update', 'propose_activity', 'propose_note']);

// Enriquece o rascunho com os nomes que a pessoa reconhece (deal, etapa atual,
// etapa proposta) — o front mostra "de X para Y", não ids soltos.
async function describeProposalTarget(
  supabase: SupabaseClientInstance,
  clientId: string,
  stageNames: Map<string, string>,
  kind: string,
  input: DbRow,
): Promise<DbRow> {
  const dealId = String(input?.deal_pipedrive_id || '');
  let deal: DbRow | null = null;
  if (dealId) {
    const { data } = await supabase
      .from('pipedrive_deals')
      .select('id, pipedrive_id, title, stage_id, amount, currency, expected_close_date, organization_name')
      .eq('client_id', clientId)
      .eq('pipedrive_id', dealId)
      .maybeSingle();
    deal = isRecord(data) ? data : null;
  }
  return {
    kind,
    input,
    deal_pipedrive_id: dealId,
    deal_uuid: deal?.id ?? null,
    deal_title: deal?.title ?? null,
    org_name: deal?.organization_name ?? null,
    current: deal
      ? {
          stage_id: deal.stage_id,
          stage_name: deal.stage_id ? stageNames.get(String(deal.stage_id)) ?? null : null,
          amount: deal.amount,
          currency: deal.currency,
          expected_close_date: deal.expected_close_date,
          title: deal.title,
        }
      : null,
    proposed_stage_name: input?.stage_id ? stageNames.get(String(input.stage_id)) ?? null : null,
  };
}

async function runTool(
  supabase: SupabaseClientInstance,
  clientId: string,
  stageNames: Map<string, string>,
  name: string,
  input: DbRow,
): Promise<string> {
  const lim = (v: unknown, def: number, max: number) =>
    Math.min(Math.max(parseInt(String(v || def), 10) || def, 1), max);

  if (name === 'account_metrics') {
    const months = lim(input?.months, 6, 24);
    const start = new Date();
    start.setMonth(start.getMonth() - months);
    const startDate = start.toISOString().slice(0, 10);
    let wonQ = supabase.from('pipedrive_deals')
      .select('amount, currency, won_date')
      .eq('client_id', clientId).eq('status', 'won')
      .gte('won_date', startDate).limit(1000);
    let lostQ = supabase.from('pipedrive_deals')
      .select('lost_reason')
      .eq('client_id', clientId).eq('status', 'lost')
      .gte('lost_time', start.toISOString()).limit(1000);
    let openQ = supabase.from('pipedrive_deals')
      .select('amount')
      .eq('client_id', clientId).eq('status', 'open').limit(1000);
    if (input?.org_search) {
      const s = `%${String(input.org_search).replace(/[%_]/g, '')}%`;
      wonQ = wonQ.ilike('organization_name', s);
      lostQ = lostQ.ilike('organization_name', s);
      openQ = openQ.ilike('organization_name', s);
    }
    const [won, lost, open] = await Promise.all([wonQ, lostQ, openQ]);
    const wonRows = toRows(won.data);
    const lostRows = toRows(lost.data);
    const openRows = toRows(open.data);
    const wonRevenue = wonRows.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const lostReasons: Record<string, number> = {};
    for (const d of lostRows) {
      const r = (textValue(d.lost_reason) || 'sem motivo registrado').trim();
      lostReasons[r] = (lostReasons[r] || 0) + 1;
    }
    return JSON.stringify({
      period_months: months,
      org_filter: input?.org_search || null,
      currency: wonRows[0]?.currency || null,
      won: { count: wonRows.length, total_revenue: wonRevenue, aov: wonRows.length ? Math.round((wonRevenue / wonRows.length) * 100) / 100 : null },
      lost: {
        count: lostRows.length,
        top_reasons: Object.entries(lostReasons).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([reason, count]) => ({ reason, count })),
      },
      open: { count: openRows.length, total_value: openRows.reduce((s, d) => s + (Number(d.amount) || 0), 0) },
      win_rate: (wonRows.length + lostRows.length) > 0 ? Math.round((wonRows.length / (wonRows.length + lostRows.length)) * 100) : null,
    });
  }

  if (name === 'list_deals') {
    let q = supabase.from('pipedrive_deals')
      .select('pipedrive_id, title, organization_name, amount, currency, status, stage_id, won_date, lost_reason, pipedrive_add_time, expected_close_date')
      .eq('client_id', clientId)
      .order('pipedrive_add_time', { ascending: false })
      .limit(lim(input?.limit, 10, 20));
    if (input?.status) q = q.eq('status', String(input.status));
    if (input?.search) {
      const s = String(input.search).replace(/[%_,()]/g, '');
      q = q.or(`title.ilike.%${s}%,organization_name.ilike.%${s}%`);
    }
    const { data } = await q;
    return JSON.stringify(toRows(data).map((d) => ({
      pipedrive_id: d.pipedrive_id,
      title: d.title,
      org: d.organization_name,
      amount: d.amount, currency: d.currency,
      status: d.status,
      stage: stageNames.get(String(d.stage_id)) || d.stage_id,
      created: textValue(d.pipedrive_add_time).slice(0, 10),
      won_date: d.won_date || null,
      lost_reason: d.lost_reason || null,
      expected_close: d.expected_close_date || null,
    })));
  }

  if (name === 'deal_history') {
    const dealId = String(input?.deal_pipedrive_id || '');
    const [deal, acts, notes] = await Promise.all([
      supabase.from('pipedrive_deals')
        .select('pipedrive_id, title, organization_name, amount, currency, status, stage_id, won_date, lost_reason, pipedrive_add_time')
        .eq('client_id', clientId).eq('pipedrive_id', dealId).maybeSingle(),
      supabase.from('pipedrive_activities')
        .select('subject, type, due_date, done, note')
        .eq('client_id', clientId).eq('deal_pipedrive_id', dealId)
        .order('due_date', { ascending: false }).limit(15),
      supabase.from('pipedrive_notes')
        .select('content, user_name, pipedrive_add_time')
        .eq('client_id', clientId).eq('deal_pipedrive_id', dealId)
        .order('pipedrive_add_time', { ascending: false }).limit(10),
    ]);
    const planningRow = isRecord(planning.data) ? planning.data : null;
    const dealRow = isRecord(deal.data) ? deal.data : null;
    if (!dealRow) return JSON.stringify({ error: 'deal não encontrado' });
    return JSON.stringify({
      deal: { ...dealRow, stage: stageNames.get(String(dealRow.stage_id)) || dealRow.stage_id },
      activities: toRows(acts.data).map((a) => ({
        date: a.due_date, type: a.type, subject: a.subject, done: a.done,
        note: a.note ? stripHtml(String(a.note)).slice(0, 250) : null,
      })),
      notes: toRows(notes.data).map((n) => ({
        date: (textValue(n.pipedrive_add_time)).slice(0, 10), by: n.user_name,
        content: stripHtml(String(n.content || '')).slice(0, 250),
      })),
    });
  }

  if (name === 'recent_activities') {
    let q = supabase.from('pipedrive_activities')
      .select('subject, type, due_date, done, deal_pipedrive_id')
      .eq('client_id', clientId)
      .order('due_date', { ascending: false })
      .limit(lim(input?.limit, 12, 20));
    if (input?.only_open === true) q = q.eq('done', false);
    const { data } = await q;
    const acts = toRows(data);
    const dealIds = Array.from(new Set(acts.map((a) => a.deal_pipedrive_id).filter(Boolean).map(String)));
    const titles = new Map<string, string>();
    if (dealIds.length > 0) {
      const { data: deals } = await supabase.from('pipedrive_deals')
        .select('pipedrive_id, title, organization_name')
        .eq('client_id', clientId).in('pipedrive_id', dealIds);
      toRows(deals).forEach((d) => titles.set(String(d.pipedrive_id), textValue(d.organization_name || d.title)));
    }
    return JSON.stringify(acts.map((a) => ({
      date: a.due_date, type: a.type, subject: a.subject, done: a.done,
      deal: a.deal_pipedrive_id ? (titles.get(String(a.deal_pipedrive_id)) || a.deal_pipedrive_id) : null,
    })));
  }

  if (name === 'funnel_snapshot') {
    const { data: clientData } = await supabase.from('clients')
      .select('pipedrive_pipeline_id').eq('id', clientId).maybeSingle();
    const clientRow = toRecord(clientData);
    let q = supabase.from('pipedrive_deals')
      .select('amount, stage_id, pipeline_id')
      .eq('client_id', clientId).eq('status', 'open').limit(2000);
    const pipelineId = textValue(clientRow.pipedrive_pipeline_id);
    if (pipelineId) q = q.eq('pipeline_id', pipelineId);
    const { data } = await q;
    const byStage: Record<string, { count: number; value: number }> = {};
    for (const d of toRows(data)) {
      const k = String(d.stage_id);
      byStage[k] = byStage[k] || { count: 0, value: 0 };
      byStage[k].count += 1;
      byStage[k].value += Number(d.amount) || 0;
    }
    return JSON.stringify(Object.entries(byStage).map(([stageId, v]) => ({
      stage: stageNames.get(stageId) || stageId, count: v.count, value: v.value,
    })));
  }

  if (name === 'account_diagnosis') {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthStartDate = monthStart.toISOString().slice(0, 10);
    const d30 = new Date(Date.now() - 30 * 86400_000).toISOString();

    const { data: clientData } = await supabase.from('clients')
      .select('pipedrive_pipeline_id').eq('id', clientId).maybeSingle();
    const pipelineId = textValue(toRecord(clientData).pipedrive_pipeline_id) || null;

    let openQ = supabase.from('pipedrive_deals')
      .select('pipedrive_id, title, organization_name, amount, currency, stage_id, pipedrive_update_time')
      .eq('client_id', clientId).eq('status', 'open').limit(2000);
    if (pipelineId) openQ = openQ.eq('pipeline_id', pipelineId);

    const [planning, wonMonth, meetingsMonth, newDealsMonth, openDeals, doneActs30] = await Promise.all([
      supabase.from('monthly_planning')
        .select('revenue_target, meetings_target, expected_prospects')
        .eq('client_id', clientId)
        .eq('year', now.getUTCFullYear()).eq('month', now.getUTCMonth() + 1)
        .maybeSingle(),
      supabase.from('pipedrive_deals')
        .select('amount')
        .eq('client_id', clientId).eq('status', 'won')
        .gte('won_date', monthStartDate).limit(1000),
      supabase.from('meetings')
        .select('id', { count: 'estimated', head: true })
        .eq('client_id', clientId).gte('created_at', monthStart.toISOString()),
      supabase.from('pipedrive_deals')
        .select('id', { count: 'estimated', head: true })
        .eq('client_id', clientId).gte('pipedrive_add_time', monthStart.toISOString()),
      openQ,
      supabase.from('pipedrive_activities')
        .select('type')
        .eq('client_id', clientId).eq('done', true)
        .gte('due_date', d30.slice(0, 10)).limit(2000),
    ]);

    const open = toRows(openDeals.data);
    // Órfãos: abertos sem NENHUMA atividade aberta agendada
    const openIds = open.map((d) => String(d.pipedrive_id ?? ''));
    const withNext = new Set<string>();
    for (let i = 0; i < openIds.length; i += 300) {
      const chunk = openIds.slice(i, i + 300);
      const { data } = await supabase.from('pipedrive_activities')
        .select('deal_pipedrive_id')
        .eq('client_id', clientId).eq('done', false)
        .in('deal_pipedrive_id', chunk).limit(1000);
      toRows(data).forEach((a) => withNext.add(String(a.deal_pipedrive_id)));
    }
    const daysSince = (iso: unknown) =>
      typeof iso === 'string' && iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000) : null;
    const orphans = open.filter((d) => !withNext.has(String(d.pipedrive_id)));
    const stalled = open.filter((d) => (daysSince(d.pipedrive_update_time) ?? 0) > 30);
    const topOrphans = [...orphans]
      .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
      .slice(0, 5)
      .map((d) => ({
        title: d.title, org: d.organization_name, amount: d.amount,
        stage: stageNames.get(String(d.stage_id)) || d.stage_id,
        days_without_update: daysSince(d.pipedrive_update_time),
      }));

    // Mix de atividades concluídas (30d) por tipo
    const mix: Record<string, number> = {};
    for (const a of toRows(doneActs30.data)) {
      const t = textValue(a.type) || 'outro';
      mix[t] = (mix[t] || 0) + 1;
    }

    // Etapas do pipeline sem objetivo/cadência no canvas
    let stagesWithoutConfig: string[] = [];
    if (pipelineId) {
      const [{ data: pipeStages }, { data: canvasData }] = await Promise.all([
        supabase.from('pipedrive_stages')
          .select('pipedrive_id, name').eq('client_id', clientId)
          .eq('pipeline_id', pipelineId).order('stage_order', { ascending: true }),
        supabase.from('sales_model_canvas')
          .select('id').eq('client_id', clientId)
          .eq('pipeline_id', pipelineId).eq('is_active', true).maybeSingle(),
      ]);
      const canvas = isRecord(canvasData) ? canvasData : null;
      if (canvas) {
        const { data: cfgs } = await supabase.from('canvas_stage_config')
          .select('pipedrive_stage_id').eq('canvas_id', String(canvas.id));
        const configured = new Set(toRows(cfgs).map((c) => String(c.pipedrive_stage_id)));
        stagesWithoutConfig = toRows(pipeStages)
          .filter((s) => !configured.has(String(s.pipedrive_id)))
          .map((s) => textValue(s.name));
      } else {
        stagesWithoutConfig = ['(canvas de vendas não configurado para este pipeline)'];
      }
    }

    const wonRows = toRows(wonMonth.data);
    const planningRow = isRecord(planning.data) ? planning.data : null;
    const wonRevenue = wonRows.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    return JSON.stringify({
      month: monthStartDate.slice(0, 7),
      planning_vs_actual: {
        revenue: { target: planningRow?.revenue_target ?? null, actual: wonRevenue, won_deals: wonRows.length },
        meetings_created: { target: planningRow?.meetings_target ?? null, actual: meetingsMonth.count ?? 0 },
        new_prospects: { target: planningRow?.expected_prospects ?? null, actual: newDealsMonth.count ?? 0 },
        has_planning: !!planningRow,
      },
      open_deals: { total: open.length, total_value: open.reduce((s, d) => s + (Number(d.amount) || 0), 0) },
      orphans_no_next_activity: { count: orphans.length, top_by_value: topOrphans },
      stalled_over_30d: { count: stalled.length },
      activity_mix_last_30d: mix,
      funnel_stages_without_playbook: stagesWithoutConfig,
    });
  }

  if (name === 'goal_review') {
    const now = new Date();
    const curYear = now.getUTCFullYear();
    const curMonth = now.getUTCMonth() + 1;
    const windowStart = new Date(Date.UTC(curYear, now.getUTCMonth() - 6, 1));
    const windowStartIso = windowStart.toISOString();
    const windowStartDate = windowStartIso.slice(0, 10);
    const monthKey = (iso: string) => iso.slice(0, 7); // yyyy-MM

    const [won, lostCount, created, meetings, planning] = await Promise.all([
      supabase.from('pipedrive_deals')
        .select('amount, currency, won_date, pipedrive_add_time')
        .eq('client_id', clientId).eq('status', 'won')
        .gte('won_date', windowStartDate).limit(2000),
      supabase.from('pipedrive_deals')
        .select('id', { count: 'estimated', head: true })
        .eq('client_id', clientId).eq('status', 'lost')
        .gte('lost_time', windowStartIso),
      supabase.from('pipedrive_deals')
        .select('pipedrive_add_time')
        .eq('client_id', clientId)
        .gte('pipedrive_add_time', windowStartIso).limit(5000),
      supabase.from('meetings')
        .select('created_at')
        .eq('client_id', clientId)
        .gte('created_at', windowStartIso).limit(2000),
      supabase.from('monthly_planning')
        .select('revenue_target, meetings_target, expected_prospects, aov_target')
        .eq('client_id', clientId).eq('year', curYear).eq('month', curMonth)
        .maybeSingle(),
    ]);

    // Série mensal (yyyy-MM → agregados)
    const series: Record<string, SeriesEntry> = {};
    const ensure = (k: string) => (series[k] = series[k] || { revenue: 0, won: 0, prospects: 0, meetings: 0 });
    const leadTimes: number[] = [];
    for (const d of toRows(won.data)) {
      if (!d.won_date) continue;
      const wonDate = String(d.won_date);
      const s = ensure(monthKey(wonDate));
      s.revenue += Number(d.amount) || 0;
      s.won += 1;
      if (d.pipedrive_add_time) {
        const days = (new Date(wonDate).getTime() - new Date(String(d.pipedrive_add_time)).getTime()) / 86400_000;
        if (days >= 0 && days < 400) leadTimes.push(days);
      }
    }
    for (const d of toRows(created.data)) {
      if (d.pipedrive_add_time) ensure(monthKey(String(d.pipedrive_add_time))).prospects += 1;
    }
    for (const m of toRows(meetings.data)) {
      if (m.created_at) ensure(monthKey(String(m.created_at))).meetings += 1;
    }

    const curKey = `${curYear}-${String(curMonth).padStart(2, '0')}`;
    const monthsSorted = Object.keys(series).sort();
    const pastMonths = monthsSorted.filter((k) => k < curKey);
    const avg = (keys: string[], f: (s: SeriesEntry) => number) =>
      keys.length ? Math.round((keys.reduce((sum, k) => sum + f(series[k]), 0) / keys.length) * 100) / 100 : null;
    const last3 = pastMonths.slice(-3);
    const wonRows = toRows(won.data);
    const totalWonRevenue = wonRows.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const aov6m = wonRows.length ? Math.round((totalWonRevenue / wonRows.length) * 100) / 100 : null;
    const winRate = (wonRows.length + (lostCount.count || 0)) > 0
      ? Math.round((wonRows.length / (wonRows.length + (lostCount.count || 0))) * 100)
      : null;
    const avgLeadTimeDays = leadTimes.length
      ? Math.round(leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length)
      : null;

    // Matemática reversa da meta de receita do mês (pelo histórico)
    const target = Number(planningRow?.revenue_target) || null;
    const neededWon = target && aov6m ? Math.ceil(target / aov6m) : null;
    const neededProspects = neededWon && winRate ? Math.ceil(neededWon / (winRate / 100)) : null;

    const daysInMonth = new Date(curYear, curMonth, 0).getDate();
    const cur = series[curKey] || { revenue: 0, won: 0, prospects: 0, meetings: 0 };

    return JSON.stringify({
      currency: wonRows[0]?.currency || null,
      monthly_series_last_6m: pastMonths.map((k) => ({ month: k, ...series[k] })),
      averages: {
        last_3m: { revenue: avg(last3, (s) => s.revenue), won: avg(last3, (s) => s.won), prospects: avg(last3, (s) => s.prospects), meetings: avg(last3, (s) => s.meetings) },
        last_6m: { revenue: avg(pastMonths, (s) => s.revenue), won: avg(pastMonths, (s) => s.won), prospects: avg(pastMonths, (s) => s.prospects), meetings: avg(pastMonths, (s) => s.meetings) },
      },
      aov_6m: aov6m,
      win_rate_6m_pct: winRate,
      avg_lead_time_days: avgLeadTimeDays,
      current_month: {
        month: curKey,
        pct_of_month_elapsed: Math.round((now.getUTCDate() / daysInMonth) * 100),
        targets: planningRow,
        actual: cur,
      },
      reverse_math_for_revenue_target: target
        ? { revenue_target: target, needed_won_deals: neededWon, needed_new_prospects: neededProspects, based_on: 'AOV 6m e win rate 6m' }
        : { note: 'sem meta de receita no planejamento deste mês' },
      caveats: {
        prospects_capped: toRows(created.data).length >= 5000 ? 'contagem de prospects pode estar truncada em 5000' : null,
      },
    });
  }

  return JSON.stringify({ error: `ferramenta desconhecida: ${name}` });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');

    const authHeader = req.headers.get('Authorization') || '';
    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await authClient.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Não autenticado' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const userId = userData.user.id;

    const requestBody = toRecord(await req.json());
    const clientId = requestBody.clientId;
    const messages = requestBody.messages;
    if (typeof clientId !== 'string' || !clientId || !isUnknownArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'clientId e messages são obrigatórios' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Mesmo controle de acesso do copilot-suggest
    const { data: assignment } = await supabase
      .from('client_user_assignments')
      .select('id').eq('client_id', clientId).eq('user_id', userId).maybeSingle();
    const { data: roleRows } = await supabase
      .from('user_roles').select('role').eq('user_id', userId);
    const roles = toRows(roleRows).map((r) => textValue(r.role));
    const isPrivileged = roles.some((r) => ['manager', 'owner', 'developer'].includes(r));
    if ((!assignment && !isPrivileged) || roles.includes('client')) {
      return new Response(JSON.stringify({ error: 'Sem acesso a este cliente' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Teto mensal de IA
    const { data: monthRows } = await supabase
      .from('ai_usage_log').select('estimated_cost_usd').gte('created_at', monthStartIso());
    const spentThisMonth = toRows(monthRows).reduce((acc, r) => acc + Number(r.estimated_cost_usd || 0), 0);
    if (spentThisMonth >= AI_MONTHLY_BUDGET_USD) {
      return new Response(JSON.stringify({
        error: `Orçamento mensal de IA atingido (US$ ${spentThisMonth.toFixed(2)} de ${AI_MONTHLY_BUDGET_USD}).`,
      }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Contexto fixo: nome da conta + mapa de etapas (barato, evita id cru nas respostas)
    const [{ data: clientData }, { data: stages }] = await Promise.all([
      supabase.from('clients').select('name').eq('id', clientId).maybeSingle(),
      supabase.from('pipedrive_stages').select('pipedrive_id, name').eq('client_id', clientId),
    ]);
    const clientRow = toRecord(clientData);
    const stageNames = new Map<string, string>(toRows(stages).map((s): [string, string] => [
      String(s.pipedrive_id),
      textValue(s.name),
    ]));

    const template = await getPromptTemplate(supabase, 'copilot-crm-chat.system', clientId, DEFAULT_SYSTEM_TEMPLATE);
    const systemPrompt = renderTemplate(template, {
      client_name: textValue(clientRow.name),
      today: new Date().toISOString().slice(0, 10),
    });

    // Histórico do chat vem do front (stateless): últimas 12 mensagens, capadas
    const convo: ChatMessage[] = messages.slice(-12).map((message) => {
      const m = toRecord(message);
      return {
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 4000),
      };
    });

    // ---- Tool-loop ----
    const llmStartedAt = Date.now();
    let totalIn = 0;
    let totalOut = 0;
    const toolsUsed: string[] = [];
    const proposals: DbRow[] = [];
    let finalText = '';

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1500,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'low' },
          system: systemPrompt,
          tools: TOOLS,
          messages: convo,
        }),
      });

      if (!response.ok) {
        const status = response.status;
        console.error('Anthropic error:', status, await response.text());
        const msg = status === 429 ? 'Rate limit da IA — tente de novo em instantes'
          : status === 401 || status === 403 ? 'ANTHROPIC_API_KEY inválida'
          : `Erro da API de IA (${status})`;
        return new Response(JSON.stringify({ error: msg }), {
          status: status === 429 ? 429 : 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const data = toRecord(await response.json());
      const usage = toRecord(data.usage);
      totalIn += Number(usage.input_tokens || 0);
      totalOut += Number(usage.output_tokens || 0);

      if (data.stop_reason === 'refusal') {
        return new Response(JSON.stringify({ error: 'A IA recusou processar este conteúdo.' }), {
          status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const contentBlocks = toRows(data.content);
      const toolUses = contentBlocks.filter((block) =>
        block.type === 'tool_use' && typeof block.name === 'string' && typeof block.id === 'string');
      if (data.stop_reason === 'tool_use' && toolUses.length > 0 && round < MAX_TOOL_ROUNDS) {
        // Ecoa o conteúdo COMPLETO (inclui blocos de thinking, exigido pela API)
        convo.push({ role: 'assistant', content: contentBlocks });
        const results: DbRow[] = [];
        for (const tu of toolUses) {
          const toolName = textValue(tu.name);
          toolsUsed.push(toolName);
          let result: string;
          // Ferramenta de PROPOSTA não escreve no CRM: vira um rascunho que
          // volta para o front, onde a pessoa edita os campos e confirma.
          if (PROPOSAL_TOOLS.has(toolName)) {
            const enriched = await describeProposalTarget(supabase, clientId, stageNames, toolName, toRecord(tu.input));
            proposals.push(enriched);
            result = JSON.stringify({
              ok: true,
              note: 'Rascunho devolvido ao vendedor para revisão e confirmação. NÃO afirme que a mudança já foi aplicada; diga que está aguardando a confirmação dele.',
            });
          } else {
            try {
              result = await runTool(supabase, clientId, stageNames, toolName, toRecord(tu.input));
            } catch (e) {
              result = JSON.stringify({ error: e instanceof Error ? e.message : 'erro na consulta' });
            }
          }
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: result.slice(0, 12000) });
        }
        convo.push({ role: 'user', content: results });
        continue;
      }

      finalText = contentBlocks
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => textValue(block.text))
        .join('\n')
        .trim();
      break;
    }

    if (!finalText) {
      finalText = 'Não consegui fechar a resposta com os dados disponíveis. Tente reformular a pergunta ou restringir o recorte (ex.: período ou empresa).';
    }
    finalText = stripDashes(finalText);

    const llmLatencyMs = Date.now() - llmStartedAt;
    const cost = (totalIn / 1e6) * PRICE_IN_PER_MTOK + (totalOut / 1e6) * PRICE_OUT_PER_MTOK;
    await supabase.from('ai_usage_log').insert({
      fn: 'copilot-crm-chat',
      model: MODEL,
      input_tokens: totalIn,
      output_tokens: totalOut,
      estimated_cost_usd: Number(cost.toFixed(5)),
    });
    await supabase.from('copilot_llm_traces').insert({
      client_id: clientId,
      user_id: userId,
      fn: 'copilot-crm-chat',
      model: MODEL,
      system_prompt: systemPrompt,
      user_prompt: `${String(toRecord(messages[messages.length - 1]).content || '').slice(0, 4000)}\n\n[tools: ${toolsUsed.join(', ') || 'nenhuma'}]`,
      response_text: finalText,
      input_tokens: totalIn,
      output_tokens: totalOut,
      estimated_cost_usd: Number(cost.toFixed(5)),
      latency_ms: llmLatencyMs,
    });

    return new Response(
      JSON.stringify({ reply: finalText, tools_used: Array.from(new Set(toolsUsed)), proposals }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: unknown) {
    console.error('Error in copilot-crm-chat function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
