// Catálogo de métricas do developer.
//
// O dev não batiza métrica: ele ESCOLHE uma da lista e o número aparece somado
// nas quatro contas. Por isso o nome vem daqui, não do banco — developer_metrics
// guarda só a escolha (metric_source).
//
// TODAS as métricas são do TIME, não do dev. Quem produz o número são os SDRs,
// no check-out deles: leads validados, a parcela vinda do bot, reuniões
// marcadas. O dev é responsável pelo insumo (o bot que gera os leads), não pelo
// registro — por isso a leitura nunca filtra pelo user_id do dev.
//
// Nenhuma consulta filtra client_id: o recorte é o dia, somando Summit + Harbor
// + Northstar + Cedar.
//
// Duas exceções declaradas, que NÃO saem do check-out dos SDRs:
//
// NO-SHOW — não existe meta de no-show nos check-outs (só "Reuniões feitas"),
// então esse número sai do status das reuniões em `meetings`.
//
// LEADS VALIDADOS — sai da planilha "List Building - SalesOps", pela edge
// function lead-rotation-sheet. O que o time acompanha aqui não é o total
// declarado pelos SDRs, e sim quanto de ROTAÇÃO cada conta consumiu no dia e
// quanto ainda resta de estoque para ela puxar — informação que só existe na
// planilha. O detalhamento, por isso, é POR CONTA e não por pessoa.
//
// A meta é do DIA e é definida no check-in (developer_metric_entries.target);
// o realizado é calculado e congelado no check-out.

import { supabase } from '@/integrations/supabase/client';
import { parseJsonField } from '@/lib/parseJsonField';

// src/integrations/supabase/types.ts é GERADO e ainda não conhece
// developer_metrics / developer_metric_entries. Acesso destipado isolado aqui.
const db = supabase as unknown as { from: (table: string) => any };

export type DevMetricSource =
  | 'leads_validated'
  | 'bot_leads'
  | 'meetings_booked'
  | 'meetings_no_show';

export interface DevMetricSourceMeta {
  value: DevMetricSource;
  label: string;
  /** De onde sai o número, para a pessoa saber o que está assinando. */
  help: string;
}

export const DEV_METRIC_SOURCES: DevMetricSourceMeta[] = [
  {
    value: 'bot_leads',
    label: 'Leads do Bot',
    help: 'A parcela de leads validados que cada SDR declarou como vinda do bot.',
  },
  {
    value: 'leads_validated',
    label: 'Leads validados',
    help: 'Rotação consumida por cada conta no dia, com o estoque que resta para ela, direto da planilha List Building.',
  },
  {
    value: 'meetings_booked',
    label: 'Reuniões marcadas',
    help: 'Reuniões marcadas declaradas pelos SDRs no check-out do dia.',
  },
  {
    value: 'meetings_no_show',
    label: 'No-shows',
    help: 'Reuniões previstas para o dia com status no-show. Não é declarado no check-out: sai do registro das reuniões.',
  },
];

export function isDevMetricSource(v: unknown): v is DevMetricSource {
  return DEV_METRIC_SOURCES.some((s) => s.value === v);
}

export function metricMeta(v: unknown): DevMetricSourceMeta | null {
  return DEV_METRIC_SOURCES.find((s) => s.value === v) ?? null;
}

export function metricSourceLabel(v: unknown): string | null {
  return metricMeta(v)?.label ?? null;
}

// Os SDRs cadastraram o recorte de bot com nomes diferentes ("Leads BOT",
// "Leads validados BOT"), então casamos por padrão — mesma estratégia que o
// check-out já usa para as variantes de "Reuniões Feitas". Exigir nome exato
// perderia metade das metas ativas.
const isBotLeadGoal = (name?: string | null): boolean => /\bbot\b/i.test((name || '').trim());

/** Uma linha do detalhamento que aparece sob o número no check-out. */
export interface DevMetricContribution {
  /** Chave estável da linha: o user_id por pessoa, o nome da conta por conta. */
  userId: string;
  name: string;
  value: number;
}

/** Uma conta na tabela de leads validados. Números do dia + estoque atual. */
export interface LeadAccountVM {
  conta: string;
  /** Todo lead que a conta consumiu no dia, qualquer origem. */
  validados: number;
  meta: number;
  /** Recortes de `validados` por origem. Os quatro somados fecham exatamente
   *  com `validados`. `outros` é a gaveta do resto (Reaproveitamento,
   *  Reactivation, origem em branco) e costuma ser zero. */
  bot: number;
  rotacao: number;
  manual: number;
  outros: number;
  estoque: number;
}

export interface DevMetricResult {
  total: number;
  breakdown: DevMetricContribution[];
  /** Só em leads validados: o detalhamento é uma TABELA por conta, não linhas
   *  nome/valor. Quando presente, a UI ignora o breakdown. */
  accounts?: LeadAccountVM[];
}

/**
 * Resolve o valor do dia para as fontes pedidas, com o detalhamento por pessoa.
 * Fontes que falharem ficam DE FORA do mapa (não viram 0), para o chamador
 * distinguir "deu zero" de "não deu para calcular".
 */
export async function resolveDevMetrics(
  sources: DevMetricSource[],
  dateISO: string,
): Promise<Map<DevMetricSource, DevMetricResult>> {
  const out = new Map<DevMetricSource, DevMetricResult>();
  const wanted = new Set(sources);
  if (wanted.size === 0) return out;

  const nameOf = new Map<string, string>();
  const addName = (rows: Array<{ id: string; full_name?: string | null; email?: string | null }>) => {
    for (const p of rows) nameOf.set(p.id, p.full_name || p.email || 'Sem nome');
  };

  const build = (perUser: Map<string, number>): DevMetricResult => {
    const breakdown = [...perUser.entries()]
      .map(([userId, value]) => ({ userId, name: nameOf.get(userId) ?? 'Sem nome', value }))
      .filter((c) => c.value !== 0)
      .sort((a, b) => b.value - a.value);
    return { total: breakdown.reduce((s, c) => s + c.value, 0), breakdown };
  };

  // --- Leads validados: rotação e estoque da planilha List Building ----------
  // Passa pela edge function porque ler a planilha exige o refresh token do
  // Google e o client secret, que só existem no servidor. O detalhamento aqui
  // é POR CONTA (Northstar, Cedar, Harbor, Summit), não por pessoa.
  if (wanted.has('leads_validated')) {
    const { data, error } = await supabase.functions.invoke('lead-rotation-sheet', {
      body: { date: dateISO },
    });
    // Fonte externa pode cair (planilha sem acesso, Google fora do ar). Nesse
    // caso a métrica fica DE FORA do mapa e a UI diz "não foi possível
    // calcular" — melhor que mostrar zero e o dev assinar um número falso.
    if (!error && data && !data.error && Array.isArray(data.contas)) {
      // A ordem vem pronta da função (maior meta primeiro); não reordenamos.
      const contas: LeadAccountVM[] = (data.contas as Record<string, unknown>[]).map((c) => ({
        conta: String(c.conta ?? ''),
        validados: Number(c.validados) || 0,
        meta: Number(c.meta) || 0,
        bot: Number(c.bot) || 0,
        rotacao: Number(c.rotacao) || 0,
        manual: Number(c.manual) || 0,
        outros: Number(c.outros) || 0,
        estoque: Number(c.estoque) || 0,
      }));
      out.set('leads_validated', {
        total: contas.reduce((s, c) => s + c.validados, 0),
        breakdown: [], // esta métrica se explica pela tabela, não por linhas
        accounts: contas,
      });
    }
  }

  // --- Métricas declaradas no check-out dos SDRs -----------------------------
  const needsLogs = wanted.has('bot_leads') || wanted.has('meetings_booked');

  if (needsLogs) {
    const { data, error } = await supabase
      .from('daily_checkin_logs')
      .select('user_id, checkout_meetings_achieved, checkout_custom_goals_achieved')
      .eq('log_date', dateISO)
      .not('checkout_at', 'is', null);

    if (!error) {
      const rows = (data ?? []) as Record<string, unknown>[];
      const userIds = [...new Set(rows.map((r) => String(r.user_id)))];
      if (userIds.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        addName((profs ?? []) as never);
      }

      const bot = new Map<string, number>();
      const meetings = new Map<string, number>();
      const bump = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

      for (const r of rows) {
        const uid = String(r.user_id);

        const goals = parseJsonField<{
          id?: string;
          goal_name?: string;
          achieved?: unknown;
          status?: unknown;
        }>(r.checkout_custom_goals_achieved);

        for (const g of goals) {
          // Itens com `status` são tarefas de developer, não meta numérica.
          if (!g || typeof g !== 'object' || 'status' in g) continue;
          const value = Number(g.achieved) || 0;
          if (isBotLeadGoal(g.goal_name)) bump(bot, uid, value);
        }

        bump(meetings, uid, Number(r.checkout_meetings_achieved) || 0);
      }

      if (wanted.has('bot_leads')) out.set('bot_leads', build(bot));
      if (wanted.has('meetings_booked')) out.set('meetings_booked', build(meetings));
    }
  }

  // --- No-show: único que não é declarado, sai do registro das reuniões ------
  if (wanted.has('meetings_no_show')) {
    const { data, error } = await supabase
      .from('meetings')
      .select('scheduled_by_user_id')
      .eq('status', 'no_show')
      .gte('scheduled_at', `${dateISO}T00:00:00`)
      .lte('scheduled_at', `${dateISO}T23:59:59`);

    if (!error) {
      const rows = (data ?? []) as Record<string, unknown>[];
      const perUser = new Map<string, number>();
      for (const r of rows) {
        const uid = r.scheduled_by_user_id ? String(r.scheduled_by_user_id) : 'sem-responsavel';
        perUser.set(uid, (perUser.get(uid) ?? 0) + 1);
      }
      const ids = [...perUser.keys()].filter((id) => id !== 'sem-responsavel');
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', ids);
        addName((profs ?? []) as never);
      }
      nameOf.set('sem-responsavel', 'Sem responsável');
      out.set('meetings_no_show', build(perUser));
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Métricas escolhidas pelo dev + meta do dia + realizado.
// ---------------------------------------------------------------------------

export interface DevMetric {
  id: string;
  metric_source: DevMetricSource;
  /** Padrão sugerido; a meta que vale é a do dia (entries.target). */
  daily_target: number | null;
  sort_order: number;
}

export interface DevMetricDay extends DevMetric {
  /** Meta definida no check-in do dia. null = só acompanhamento. */
  target: number | null;
  value: number;
  breakdown: DevMetricContribution[];
  /** Só em leads validados: a tabela por conta (ver LeadAccountVM). */
  accounts?: LeadAccountVM[];
  /** false quando o cálculo falhou — a UI diz isso em vez de fingir zero. */
  resolved: boolean;
}

export function devMetricLabel(m: { metric_source: DevMetricSource }): string {
  return metricMeta(m.metric_source)?.label ?? 'Métrica';
}

export async function loadDevMetrics(userId: string): Promise<DevMetric[]> {
  const { data, error } = await db
    .from('developer_metrics')
    .select('id, metric_source, daily_target, sort_order')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? [])
    .filter((m: Record<string, unknown>) => isDevMetricSource(m.metric_source))
    .map((m: Record<string, unknown>) => ({
      id: String(m.id),
      metric_source: m.metric_source as DevMetricSource,
      daily_target:
        m.daily_target === null || m.daily_target === undefined ? null : Number(m.daily_target),
      sort_order: Number(m.sort_order ?? 0),
    }));
}

/** Metas do dia já gravadas (check-in), por id de métrica. */
async function loadDayTargets(userId: string, dateISO: string): Promise<Map<string, number | null>> {
  const { data } = await db
    .from('developer_metric_entries')
    .select('metric_id, target')
    .eq('user_id', userId)
    .eq('log_date', dateISO);
  return new Map(
    (data ?? []).map((e: Record<string, unknown>): [string, number | null] => [
      String(e.metric_id),
      e.target === null || e.target === undefined ? null : Number(e.target),
    ]),
  );
}

/**
 * Métricas do dia: meta definida no check-in + realizado calculado.
 * `withValues=false` pula o cálculo (check-in de manhã só precisa da meta).
 */
export async function loadDevMetricsForDay(
  userId: string,
  dateISO: string,
  withValues = true,
): Promise<DevMetricDay[]> {
  const metrics = await loadDevMetrics(userId);
  if (metrics.length === 0) return [];

  const [targets, resolved] = await Promise.all([
    loadDayTargets(userId, dateISO),
    withValues
      ? resolveDevMetrics(metrics.map((m) => m.metric_source), dateISO)
      : Promise.resolve(new Map<DevMetricSource, DevMetricResult>()),
  ]);

  return metrics.map((m) => {
    const r = resolved.get(m.metric_source);
    return {
      ...m,
      // Métrica por conta traz a própria meta (soma das metas das contas), que
      // é a fonte única. Nas demais, a meta do dia vence e, sem ela, o padrão
      // de Configurações.
      target: r?.accounts
        ? r.accounts.reduce((s, c) => s + c.meta, 0)
        : targets.has(m.id) ? targets.get(m.id)! : m.daily_target,
      value: r?.total ?? 0,
      breakdown: r?.breakdown ?? [],
      accounts: r?.accounts,
      resolved: !withValues ? false : !!r,
    };
  });
}

/** Grava as metas do dia definidas no check-in. */
export async function saveDevMetricTargets(
  userId: string,
  dateISO: string,
  rows: Array<{ metricId: string; target: number | null }>,
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db.from('developer_metric_entries').upsert(
    rows.map((r) => ({
      metric_id: r.metricId,
      user_id: userId,
      log_date: dateISO,
      target: r.target,
    })),
    { onConflict: 'metric_id,log_date' },
  );
  if (error) throw error;
}

/**
 * Congela o realizado no fechamento. Mantém a meta gravada de manhã: se uma
 * reunião virar no-show amanhã, o histórico de hoje não muda.
 */
export async function saveDevMetricEntries(
  userId: string,
  dateISO: string,
  values: Array<{ metricId: string; value: number; target: number | null }>,
): Promise<void> {
  if (values.length === 0) return;
  const { error } = await db.from('developer_metric_entries').upsert(
    values.map((v) => ({
      metric_id: v.metricId,
      user_id: userId,
      log_date: dateISO,
      value: v.value,
      target: v.target,
    })),
    { onConflict: 'metric_id,log_date' },
  );
  if (error) throw error;
}

/** Desativa métricas removidas na configuração (mantém o histórico). */
export async function deactivateDevMetrics(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await db.from('developer_metrics').update({ is_active: false }).in('id', ids);
  if (error) throw error;
}

/** Cria ou atualiza as métricas escolhidas pelo dev, na ordem recebida. */
export async function saveDevMetrics(
  userId: string,
  rows: Array<{ id?: string; metric_source: DevMetricSource; daily_target: number | null }>,
): Promise<void> {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const payload: Record<string, unknown> = {
      user_id: userId,
      // `name` continua na tabela como rótulo histórico; a UI usa o catálogo.
      name: metricMeta(r.metric_source)?.label ?? null,
      metric_source: r.metric_source,
      daily_target: r.daily_target,
      sort_order: i,
      is_active: true,
    };
    if (r.id) payload.id = r.id;
    const { error } = await db.from('developer_metrics').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
  }
}
