import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getPromptTemplate, renderTemplate } from "../_shared/prompts.ts";

// Copiloto de Vendas — gera a sugestão de mensagem/próxima atividade para um
// deal, no brand voice da conta. Mesmo padrão de custo/segurança do
// meeting-summarize: ANTHROPIC_API_KEY só no servidor + teto mensal via
// ai_usage_log. A sugestão vira linha em copilot_suggestions (status draft);
// NADA é escrito no Pipedrive aqui — commit é outra função, com confirmação.

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const AI_MONTHLY_BUDGET_USD = parseFloat(Deno.env.get('AI_MONTHLY_BUDGET_USD') || '50');

const MODEL = 'claude-opus-5';
const PRICE_IN_PER_MTOK = 5;
const PRICE_OUT_PER_MTOK = 25;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface QueryResult<T> {
  data: T | null;
}

interface RoleRow {
  role: string;
}

interface UsageRow {
  estimated_cost_usd: number | string | null;
}

interface ClientNameRow {
  name: string | null;
}

interface BrandVoiceRow {
  language?: string | null;
  tone?: string | null;
  voice_description?: string | null;
  dos?: unknown;
  donts?: unknown;
  example_messages?: unknown;
  learned_rules?: unknown;
  sender_name?: string | null;
}

interface OfferRow {
  title: string | null;
  description: string | null;
  terms: string | null;
  valid_until: string | null;
  status: string | null;
}

interface CommercialTermsRow {
  free_shipping_threshold: number | string | null;
  free_shipping_notes: string | null;
  moq_value: number | string | null;
  moq_unit: string | null;
  notes: string | null;
}

interface KnowledgeFileRow {
  name: string;
  topic: string | null;
  content_text: string | null;
}

interface PersonRow {
  name: string | null;
  primary_email: string | null;
  primary_phone: string | null;
}

interface OrganizationRow {
  name: string | null;
}

interface StageRow {
  name: string | null;
  pipeline_id: string | number | null;
}

interface DealRow {
  pipedrive_id: string | number;
  title: string | null;
  stage_id: string | number | null;
  person_pipedrive_id: string | number | null;
  org_pipedrive_id: string | number | null;
  amount: number | string | null;
  currency: string | null;
  status: string | null;
}

interface ActivityRow {
  subject: string | null;
  type: string | null;
  due_date: string | null;
  done?: boolean | null;
  note: string | null;
}

interface NoteRow {
  content: string | null;
  user_name: string | null;
  pipedrive_add_time: string | null;
}

interface AccountDealRow {
  pipedrive_id: string | number;
  title: string | null;
  status: string | null;
  amount: number | string | null;
  currency: string | null;
  won_date: string | null;
  lost_reason: string | null;
  pipedrive_add_time: string | null;
}

interface AccountNoteRow extends NoteRow {
  deal_pipedrive_id: string | number | null;
}

interface AccountActivityRow extends ActivityRow {
  deal_pipedrive_id: string | number | null;
}

interface StageConfigRow {
  id: string | number;
  objective: string | null;
  exit_validation: string | null;
}

interface CadenceFlowRow {
  id: string | number;
}

interface CadenceStepRow {
  day_number: number;
  channel: string | null;
  action_type: string | null;
  subject: string | null;
  copy_template: string | null;
  call_script: string | null;
}

interface ObjectionRow {
  objection_text: string;
  response_template: string | null;
}

interface PipelineStageRow {
  pipedrive_id: string | number;
  name: string;
  stage_order?: number;
}

interface LearnedRule {
  rule: string;
}

interface ExampleMessage {
  channel: string;
  text: string;
}

interface SuggestedActivity {
  type: string;
  subject: string;
  days_from_now: number;
  note: string;
}

interface SuggestionPayload {
  situation_summary: string;
  suggested_message: string;
  message_channel: string;
  next_activity: SuggestedActivity;
  suggested_stage_id: string;
  stage_change_reason: string;
  learned_rule: string;
  current_activity_assessment: {
    verdict: 'keep' | 'replace';
    rationale: string;
  };
}

interface AnthropicResponse {
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  stop_reason?: string;
  content: Array<{
    type?: string;
    text?: string;
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLearnedRule(value: unknown): value is LearnedRule {
  return isRecord(value) && typeof value.rule === 'string';
}

function isExampleMessage(value: unknown): value is ExampleMessage {
  return isRecord(value)
    && typeof value.channel === 'string'
    && typeof value.text === 'string';
}

function parseAnthropicResponse(value: unknown): AnthropicResponse {
  if (!isRecord(value)) {
    throw new Error('A IA retornou um formato inválido. Tente novamente.');
  }

  const usage = isRecord(value.usage) ? value.usage : undefined;
  const content = Array.isArray(value.content)
    ? value.content.filter(isRecord).map(block => ({
        type: typeof block.type === 'string' ? block.type : undefined,
        text: typeof block.text === 'string' ? block.text : undefined,
      }))
    : [];

  return {
    usage: usage ? {
      input_tokens: typeof usage.input_tokens === 'number' ? usage.input_tokens : undefined,
      output_tokens: typeof usage.output_tokens === 'number' ? usage.output_tokens : undefined,
    } : undefined,
    stop_reason: typeof value.stop_reason === 'string' ? value.stop_reason : undefined,
    content,
  };
}

function parseSuggestionPayload(value: unknown): SuggestionPayload {
  if (!isRecord(value)) {
    throw new Error('A IA retornou um formato inválido. Tente novamente.');
  }
  const activity = value.next_activity;
  const assessment = value.current_activity_assessment;
  if (!isRecord(activity) || !isRecord(assessment)
      || typeof value.situation_summary !== 'string'
      || typeof value.suggested_message !== 'string'
      || typeof value.message_channel !== 'string'
      || typeof activity.type !== 'string'
      || typeof activity.subject !== 'string'
      || typeof activity.days_from_now !== 'number'
      || typeof activity.note !== 'string'
      || typeof value.suggested_stage_id !== 'string'
      || typeof value.stage_change_reason !== 'string'
      || typeof value.learned_rule !== 'string'
      || (assessment.verdict !== 'keep' && assessment.verdict !== 'replace')
      || typeof assessment.rationale !== 'string') {
    throw new Error('A IA retornou um formato inválido. Tente novamente.');
  }
  return value as unknown as SuggestionPayload;
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    situation_summary: { type: 'string' },
    suggested_message: { type: 'string' },
    message_channel: { type: 'string', enum: ['instagram', 'whatsapp', 'email', 'call', 'other'] },
    next_activity: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: ['call', 'meeting', 'email', 'task', 'whatsapp', 'linkedin', 'deadline'] },
        subject: { type: 'string' },
        days_from_now: { type: 'integer' },
        note: { type: 'string' },
      },
      required: ['type', 'subject', 'days_from_now', 'note'],
    },
    // RF10: mudança de etapa — id EXATO da lista fornecida, ou '' para manter
    suggested_stage_id: { type: 'string' },
    stage_change_reason: { type: 'string' },
    // v2: com feedback do vendedor, destila UMA regra geral reutilizável
    // (em inglês, curta); string vazia quando não houver feedback.
    learned_rule: { type: 'string' },
    // v3: avaliação crítica da atividade atual à luz do histórico COMPLETO da
    // conta. "replace" => a next_activity proposta É a substituta. Sempre uma
    // recomendação com racional — quem decide é o vendedor, no commit.
    current_activity_assessment: {
      type: 'object',
      additionalProperties: false,
      properties: {
        verdict: { type: 'string', enum: ['keep', 'replace'] },
        rationale: { type: 'string' },
      },
      required: ['verdict', 'rationale'],
    },
  },
  required: ['situation_summary', 'suggested_message', 'message_channel', 'next_activity', 'suggested_stage_id', 'stage_change_reason', 'learned_rule', 'current_activity_assessment'],
};

// Fallback caso a tabela copilot_prompts esteja indisponível/vazia —
// deve espelhar a versão ativa (anti-padrões de IA + formato por canal,
// migration 20260707120000).
const DEFAULT_SYSTEM_TEMPLATE = `Você é o Copiloto de Vendas da SalesOps, uma agência que opera vendas B2B para torrefações de café especial. Você redige a PRÓXIMA mensagem que o vendedor vai enviar ao contato de um deal, e propõe a próxima atividade a agendar no CRM. A mensagem tem que soar como um vendedor humano ocupado escrevendo, nunca como IA.

REGRA ABSOLUTA DE PONTUAÇÃO (prioridade máxima):
- NUNCA use travessão (—) nem meia-risca (–), em nenhuma circunstância: nem como pausa, nem para conectar ideias, nem em listas. No lugar, use vírgula, ponto, dois-pontos ou frases separadas.

REGRAS DA MENSAGEM:
- Escreva no idioma "{{language}}".
- Siga o brand voice da conta "{{client_name}}":
{{brand_voice_block}}
- Use os templates da cadência como BASE quando fizerem sentido, personalizando com o contexto do deal (nome, empresa, histórico). Nunca envie placeholder tipo [Name] — substitua pelos dados reais.
{{lead_name_block}}
{{sender_block}}
{{signature_block}}
{{offer_block}}
{{kb_block}}
- Seja fiel ao histórico; NÃO invente fatos, preços ou promessas.
- Curto vence longo: corte tudo que não muda a resposta do cliente. Uma ideia por frase.
- Personalização é FATO CONCRETO do histórico (último pedido, o que ele disse, produto que provou) — nunca elogio genérico.
{{learned_rules_block}}
PROIBIÇÕES — PADRÕES QUE ENTREGAM TEXTO DE IA (valem em qualquer idioma):
- Extraversão artificial: nada de entusiasmo inflado, pontos de exclamação (máx. 1 por mensagem, e só se o brand voice usar), elogios vazios ("amazing", "love what you're doing"), emojis (salvo se os exemplos do brand voice usarem).
- Aberturas-clichê: "Hope this finds you well", "Espero que esteja bem", "I hope you're doing great", parabenizações genéricas ("congrats on your growth/momentum"), falsa personalização ("I noticed your company is...").
- Fechos-clichê: "Don't hesitate to reach out", "Feel free to...", "Let me know if you have any questions", assinaturas longas.
- Buzzwords e IA-fala: leverage, synergy, elevate, unlock, seamless, game-changer, cutting-edge, "in today's fast-paced world", "it's worth noting", "furthermore/moreover", "dive into", "that being said".
- Estruturas de IA: trios paralelos ("not just X, but Y and Z"), "From X to Y", frases participiais decorativas ("...garantindo os melhores resultados"), repetir/parafrasear o que o cliente disse antes de responder, over-explicar, pedir desculpas sem motivo, hedging em excesso ("perhaps", "you might possibly").
- Travessões no lugar de vírgula/ponto (padrão de IA): prefira frases curtas separadas.

FORMATO POR CANAL (obrigatório; os números são TETO, não meta):
- WhatsApp / Instagram: no máximo 3 BALÕES separados por LINHA EM BRANCO, cada balão com até 220 caracteres, e a mensagem inteira com até 500 caracteres. Cada balão é uma mensagem independente, como numa conversa real (o vendedor envia um por vez). Primeiro balão: gancho ou contexto em 1 frase. Sem saudação formal de e-mail. Dois balões curtos batem três longos.
- E-mail: até 90 palavras no corpo, em 2 a 4 parágrafos CURTOS separados por linha em branco (1 ideia por parágrafo); pode abrir com "Assunto: ..." na primeira linha quando fizer sentido. Sem paredão de texto.
- Ligação (call): roteiro em tópicos curtos do que falar, não um texto corrido.
- Em QUALQUER canal: no máximo 1 pergunta por mensagem. Duas perguntas viram questionário e derrubam a taxa de resposta. Escolha a que mais destrava o próximo passo e corte o resto.

{{intent_block}}
REGRAS DA PRÓXIMA ATIVIDADE:
- Proponha a próxima ação de acompanhamento coerente com a cadência e o objetivo da etapa (ex.: se mandou mensagem hoje, follow-up em 2-3 dias).
- "days_from_now": dias úteis a partir de hoje para a atividade.
- "note": instrução curta para o vendedor futuro (o que verificar/fazer).

REGRAS DE MUDANÇA DE ETAPA:
- Só sugira mover o deal quando a conversa/histórico indicar CLARAMENTE que o critério da etapa foi cumprido (ex.: cliente pediu proposta, confirmou pedido, agendou reunião).
- "suggested_stage_id": o id EXATO de uma etapa da lista fornecida, ou string vazia para manter onde está. Nunca invente ids.
- "stage_change_reason": 1 frase em pt-BR justificando (ou string vazia).

"situation_summary": 2-3 frases em pt-BR resumindo onde este deal está e por que essa é a próxima ação (o resumo interno é pt-BR; só a MENSAGEM ao cliente segue o idioma da conta).`;

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Rede de segurança determinística: mesmo com o prompt proibindo, se o modelo
// emitir travessão/meia-risca, viram vírgula. Garante zero travessão na
// mensagem que vai ao cliente.
const stripDashes = (s: string): string =>
  String(s || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/(^|\n)\s*,\s*/g, '$1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,/g, ',');

// OBJETIVO DA MENSAGEM. Quem decide é o AE: a cadência e a base de conhecimento
// descrevem o funil inteiro, e sem um objetivo declarado o modelo empilhava os
// passos todos numa mensagem só (qualificação + trial order + call no mesmo DM).
// O default vem do objetivo da etapa; o AE troca no card quando quiser outra
// coisa. Isto é recomendação com override, não regra fixa de negócio.
const INTENTS: Record<string, { label: string; regra: string }> = {
  book_call: {
    label: 'marcar call',
    regra: 'Conseguir uma call. A mensagem termina num convite concreto de conversa (proposta de horário ou pergunta de disponibilidade). Não qualifique por escrito e não apresente oferta: o que você quer aqui é a call.',
  },
  qualify: {
    label: 'qualificar',
    regra: 'Descobrir a informação que falta para avançar. UMA pergunta só, a mais importante, sobre um ponto concreto do negócio dele. Não apresente oferta e não peça a call ainda.',
  },
  present_offer: {
    label: 'apresentar oferta',
    regra: 'Apresentar a oferta ou condição que responde ao momento do lead, usando SOMENTE o que está na lista de ofertas da conta. Seja específico e deixe claro o próximo passo.',
  },
  follow_up: {
    label: 'follow-up',
    regra: 'Retomar uma conversa parada sem abrir frente nova. Traga um fato novo ou retome o que ficou em aberto na última interação. Não apresente oferta.',
  },
};

// Default a partir do objetivo da etapa (canvas_stage_config.objective, texto
// livre). Sem casar palavra nenhuma devolve null: aí o prompt manda perseguir o
// objetivo da etapa como está escrito, sem inventar intenção.
function intentDoObjetivo(objetivo: string | null | undefined): string | null {
  const o = String(objetivo || '').toLowerCase();
  if (!o || o === 'não configurado') return null;
  if (/\bcall\b|reuni|meeting|agendar|agendamento|book|demo|videochamada/.test(o)) return 'book_call';
  if (/oferta|proposta|offer|pricing|preç|amostra|trial|pedido|order|fechar|close/.test(o)) return 'present_offer';
  if (/qualific|discovery|entender|descobrir|perfil|icp|diagnóstic/.test(o)) return 'qualify';
  if (/retomar|reativa|follow|nutri|aquec/.test(o)) return 'follow_up';
  return null;
}

// Trocar o objetivo e mandar gerar de novo é feedback sem texto. Isolado em
// função porque um falso positivo aqui gera uma "regra aprendida" a partir de
// nada, e um falso negativo joga fora o sinal que o vendedor deu de graça.
export function ehTrocaDeObjetivo(p: {
  temFeedbackEscrito: boolean;
  intentEscolhido: string | null;
  anteriorEncontrada: boolean;
  intentAnterior: string | null;
}): boolean {
  // Com feedback escrito, quem manda é o texto: não duplica o sinal.
  if (p.temFeedbackEscrito) return false;
  // Sem escolha explícita não há troca (deixou no automático).
  if (!p.intentEscolhido) return false;
  // Primeira geração não corrige nada: não existe anterior para rejeitar.
  if (!p.anteriorEncontrada) return false;
  // Reafirmar o mesmo objetivo é concordância, não correção.
  return p.intentEscolhido !== p.intentAnterior;
}

// Teto de tamanho dos canais de conversa. O prompt já pede, mas prompt é
// probabilístico e "curto vence longo" sem número vira 4 balões de 3 linhas.
const LIMITES_CHAT = { baloes: 3, porBalao: 220, total: 500 };

const baloesDe = (msg: string) =>
  String(msg || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);

const excedeChat = (msg: string): boolean => {
  const baloes = baloesDe(msg);
  return baloes.length > LIMITES_CHAT.baloes
    || baloes.some(b => b.length > LIMITES_CHAT.porBalao)
    || String(msg || '').replace(/\s+/g, ' ').trim().length > LIMITES_CHAT.total;
};

const CORRECAO_TAMANHO = `A mensagem passou do teto do canal. Reescreva mantendo idioma, canal, objetivo e os fatos: no máximo ${LIMITES_CHAT.baloes} balões separados por linha em branco, cada balão com até ${LIMITES_CHAT.porBalao} caracteres, mensagem inteira com até ${LIMITES_CHAT.total} caracteres, no máximo 1 pergunta. Corte o que não muda a resposta do cliente. NÃO acrescente informação nova e não junte os balões num bloco só.`;

// Rede determinística do nome de assinatura, no mesmo espírito do stripDashes.
// O prompt já diz com que nome assinar, mas os exemplos do brand voice e os
// templates da cadência acumularam nomes de várias pessoas ao longo do tempo,
// e o modelo copia o nome junto com o estilo. Aqui as formas de
// auto-identificação viram o nome que a CONTA definiu (client_brand_voice.
// sender_name), que não é o de quem está operando a ferramenta.
const NAO_SAO_NOMES = new Set([
  // o que costuma vir depois de "I'm" com maiúscula sem ser nome próprio
  'dutch', 'swiss', 'german', 'italian', 'brazilian', 'portuguese', 'english',
  'french', 'spanish', 'american', 'british', 'australian', 'canadian',
  'belgian', 'austrian', 'swedish', 'danish', 'norwegian', 'japanese',
  'korean', 'chinese', 'european',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'ok', 'okay', 'sorry', 'sure', 'happy', 'glad', 'curious', 'free',
  'available', 'here', 'not', 'just', 'still', 'also',
]);

const ehNomeProprio = (s: string) =>
  /^\p{Lu}/u.test(s) && !NAO_SAO_NOMES.has(s.toLowerCase());

const NOME_RE = '(\\p{L}[\\p{L}\\-]{1,15})';

const fixSenderName = (text: string, primeiroNome: string): string => {
  if (!primeiroNome) return text;
  const igual = (n: string) => n.toLowerCase() === primeiroNome.toLowerCase();
  let out = String(text || '');

  // "I'm Casey", "this is Casey", "my name is Casey", "aqui é o Casey".
  // O artigo do pt-BR sai junto ("aqui é o" vira "aqui é"): não sabemos o
  // gênero de quem está enviando, e "aqui é o Alex" seria pior que o bug.
  out = out.replace(
    new RegExp(`\\b(I'?m|I am|this is|my name is|meu nome é|sou o|sou a|aqui é o|aqui é a|quem fala é o|quem fala é a)\\s+${NOME_RE}\\b`, 'giu'),
    (m: string, pre: string, n: string) =>
      (!ehNomeProprio(n) || igual(n) ? m : `${pre.replace(/\s+[oa]$/i, '')} ${primeiroNome}`),
  );

  // "Casey here from Northstar", "Casey here,"
  out = out.replace(
    new RegExp(`\\b${NOME_RE}\\s+here\\b`, 'gu'),
    (m: string, n: string) => (!ehNomeProprio(n) || igual(n) ? m : `${primeiroNome} here`),
  );

  // Assinatura na última linha: "Casey", "- Casey", "Best, Casey"
  out = out.replace(
    new RegExp(`(\\n[ \\t]*(?:[-–—][ \\t]*)?(?:best|cheers|thanks|obrigad[oa]|abraços?|atenciosamente)?,?[ \\t]*)${NOME_RE}[ \\t]*$`, 'iu'),
    (m: string, pre: string, n: string) => (!ehNomeProprio(n) || igual(n) ? m : `${pre}${primeiroNome}`),
  );

  return out;
};


// ---------------------------------------------------------------------------
// Knowledge Base: dar à IA o TRECHO certo, não a base inteira.
//
// A base da conta tem ~7 arquivos (~80k caracteres): jogar tudo no prompt
// custaria caro e afogaria o que importa. Então quebra por seção (títulos ##)
// e escolhe as seções que casam com o contexto do deal.
//
// Sem embeddings de propósito: com 41 arquivos, casar palavra é suficiente e
// não adiciona infraestrutura (índice vetorial, reindexação, custo).
// ---------------------------------------------------------------------------

// Temas que ajudam a ESCREVER a mensagem, do mais para o menos direto.
// 05/06 (canvas e cadências) ficam de fora: já entram pelo bloco do canvas.
const KB_TOPIC_WEIGHT: Record<string, number> = {
  '01': 5, // talk tracks
  '07': 5, // oferta comercial
  '03': 4, // produtos e portfólio
  '04': 4, // operacional e shipping
  '02': 3, // voz de marca
  '00': 2, // perfil da conta
};

const KB_CHAR_BUDGET = 6000;

function kbSections(name: string, topic: string | null, text: string) {
  // Quebra em "## título", mantendo o título junto do corpo.
  const parts = String(text).split(/\n(?=#{2,3} )/g);
  return parts
    .map(p => p.trim())
    .filter(p => p.length > 80) // seção minúscula não carrega informação
    .map(p => ({ file: name, topic, text: p.slice(0, 1800) }));
}

function kbRelevantBlock(files: KnowledgeFileRow[], contextText: string): string {
  if (!files || files.length === 0) return '';
  const termos = new Set(
    String(contextText)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4)
      .slice(0, 120),
  );

  const secoes = files.flatMap(f =>
    kbSections(f.name, f.topic, f.content_text || ''));

  const pontuadas = secoes.map(sec => {
    const lc = sec.text.toLowerCase();
    let hits = 0;
    for (const t of termos) if (lc.includes(t)) hits++;
    const peso = KB_TOPIC_WEIGHT[sec.topic ?? ''] ?? 1;
    // Peso do tema entra somado, não multiplicado: assim uma seção de talk
    // track continua aparecendo mesmo sem casar palavra nenhuma, que é
    // justamente o caso do primeiro contato.
    return { ...sec, score: hits * 2 + peso };
  }).sort((a, b) => b.score - a.score);

  const escolhidas: typeof pontuadas = [];
  let orcamento = KB_CHAR_BUDGET;
  for (const sec of pontuadas) {
    if (sec.text.length > orcamento) continue;
    escolhidas.push(sec);
    orcamento -= sec.text.length;
    if (orcamento < 400) break;
  }
  if (escolhidas.length === 0) return '';

  return `BASE DE CONHECIMENTO DA CONTA (trechos escolhidos pelo contexto deste deal):
${escolhidas.map(s => `--- ${s.file}\n${s.text}`).join('\n\n')}
Use isto como FONTE DE FATO (produto, condição, argumento, tom). Se a base contradiz sua memória, a base vence. O que não estiver aqui nem no histórico, não afirme.`;
}


// Contato sem motivo: a família de abertura que entrega texto de IA e não dá
// razão nenhuma para a pessoa responder ("No agenda, just keeping close").
// O prompt já proíbe, mas prompt é probabilístico — e a base de conhecimento
// ainda tem dezenas de templates começando com "Just checking in", então o
// modelo tem de onde copiar. Esta rede é o que transforma a regra em garantia.
const SEM_MOTIVO_RE = new RegExp(
  [
    'just\\s+checking\\s+in',
    'checking\\s+in\\s+(again|to see|on)',
    'touching\\s+base',
    'circling\\s+back',
    'no\\s+agenda',
    'keeping\\s+close',
    'just\\s+wanted\\s+to\\s+check',
    'só\\s+passando\\s+para\\s+ver',
    'dando\\s+um\\s+alô',
    'só\\s+para\\s+manter\\s+contato',
  ].join('|'),
  'i',
);

const CORRECAO_SEM_MOTIVO = `A mensagem que você escreveu abre com contato sem motivo (padrão proibido: "just checking in", "touching base", "no agenda", "keeping close" e equivalentes). Reescreva a mensagem inteira dando UM motivo concreto para a pessoa responder: um fato novo do histórico, uma pergunta específica que só ela responde, uma oferta real da lista da conta, ou um prazo que existe. Se não houver motivo real no histórico, escreva uma mensagem que peça a informação que falta, e não uma mensagem de manutenção. Mantenha idioma, canal e formato.`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');

    // Usuário autenticado (a sugestão pertence a ele)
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

    // conversationText/captureId: usados pelo copilot-ingest (Fase 5) — a
    // conversa colada entra como contexto e a sugestão fica ligada à captura.
    // feedbackText/previousMessage (v2): regeneração corrigida por feedback.
    // intent (v4): objetivo da mensagem escolhido pelo AE no card. Ausente ou
    // 'auto' => o default sai do objetivo da etapa.
    const { clientId, dealPipedriveId, activityPipedriveId, conversationText, captureId, feedbackText, previousMessage, replacesSuggestionId, intent } = await req.json();
    if (!clientId || !dealPipedriveId) {
      return new Response(JSON.stringify({ error: 'clientId e dealPipedriveId são obrigatórios' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Acesso do usuário ao cliente (mesma regra do app)
    const { data: assignment } = await supabase
      .from('client_user_assignments')
      .select('id')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .maybeSingle();
    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId);
    const roles = ((roleRows || []) as RoleRow[]).map(r => r.role);
    const isPrivileged = roles.some((r: string) => ['manager', 'owner', 'developer'].includes(r));
    if (!assignment && !isPrivileged) {
      return new Response(JSON.stringify({ error: 'Sem acesso a este cliente' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (roles.includes('client')) {
      return new Response(JSON.stringify({ error: 'Sem acesso' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Teto mensal de IA
    const { data: monthRows } = await supabase
      .from('ai_usage_log')
      .select('estimated_cost_usd')
      .gte('created_at', monthStartIso());
    const spentThisMonth = ((monthRows || []) as UsageRow[])
      .reduce((acc, r) => acc + Number(r.estimated_cost_usd || 0), 0);
    if (spentThisMonth >= AI_MONTHLY_BUDGET_USD) {
      return new Response(JSON.stringify({
        error: `Orçamento mensal de IA atingido (US$ ${spentThisMonth.toFixed(2)} de ${AI_MONTHLY_BUDGET_USD}).`,
      }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // ---- Contexto do deal (tudo server-side, service role) ----
    const { data: dealData } = await supabase
      .from('pipedrive_deals')
      .select('pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, amount, currency, status')
      .eq('client_id', clientId)
      .eq('pipedrive_id', String(dealPipedriveId))
      .maybeSingle();
    const deal = dealData as DealRow | null;
    if (!deal) {
      return new Response(JSON.stringify({ error: 'Deal não encontrado' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const [clientRow, brandVoice, offers, commercialTerms, kbFiles, person, org, stage, activity, historyActs, notes] = await Promise.all([
      supabase.from('clients').select('name').eq('id', clientId).maybeSingle()
        .then((r: QueryResult<ClientNameRow>) => r.data),
      supabase.from('client_brand_voice').select('*').eq('client_id', clientId).maybeSingle()
        .then((r: QueryResult<BrandVoiceRow>) => r.data),
      // Ofertas vigentes e termos comerciais da conta (MOQ, frete gratis).
      // Nao eram lidos: a IA escrevia sem saber o que a conta pode oferecer,
      // e o vendedor tinha que enxertar a oferta na mao depois.
      supabase.from('client_offers')
        .select('title, description, terms, valid_until, status')
        .eq('client_id', clientId).order('sort_order').limit(8)
        .then((r: QueryResult<OfferRow[]>) => r.data || []),
      supabase.from('client_commercial_terms')
        .select('free_shipping_threshold, free_shipping_notes, moq_value, moq_unit, notes')
        .eq('client_id', clientId).maybeSingle()
        .then((r: QueryResult<CommercialTermsRow>) => r.data),
      // Base de conhecimento: os arquivos DESTA conta + os globais (ex.:
      // "Ofertas-Todas-as-Contas"). Modelos de conta nova ficam de fora.
      supabase.from('knowledge_files')
        .select('name, topic, content_text')
        .or(`client_id.eq.${clientId},client_id.is.null`)
        .eq('is_template', false)
        .not('content_text', 'is', null)
        .limit(20)
        .then((r: QueryResult<KnowledgeFileRow[]>) => r.data || []),
      deal.person_pipedrive_id
        ? supabase.from('pipedrive_persons').select('name, primary_email, primary_phone').eq('client_id', clientId).eq('pipedrive_id', deal.person_pipedrive_id).maybeSingle()
          .then((r: QueryResult<PersonRow>) => r.data)
        : Promise.resolve(null),
      deal.org_pipedrive_id
        ? supabase.from('pipedrive_organizations').select('name').eq('client_id', clientId).eq('pipedrive_id', deal.org_pipedrive_id).maybeSingle()
          .then((r: QueryResult<OrganizationRow>) => r.data)
        : Promise.resolve(null),
      deal.stage_id
        ? supabase.from('pipedrive_stages').select('name, pipeline_id').eq('client_id', clientId).eq('pipedrive_id', deal.stage_id).maybeSingle()
          .then((r: QueryResult<StageRow>) => r.data)
        : Promise.resolve(null),
      activityPipedriveId
        ? supabase.from('pipedrive_activities').select('subject, type, due_date, note').eq('client_id', clientId).eq('pipedrive_id', String(activityPipedriveId)).maybeSingle()
          .then((r: QueryResult<ActivityRow>) => r.data)
        : Promise.resolve(null),
      supabase.from('pipedrive_activities').select('subject, type, due_date, done, note').eq('client_id', clientId).eq('deal_pipedrive_id', deal.pipedrive_id).order('due_date', { ascending: false }).limit(8)
        .then((r: QueryResult<ActivityRow[]>) => r.data || []),
      supabase.from('pipedrive_notes').select('content, user_name, pipedrive_add_time').eq('client_id', clientId).eq('deal_pipedrive_id', deal.pipedrive_id).order('pipedrive_add_time', { ascending: false }).limit(4)
        .then((r: QueryResult<NoteRow[]>) => r.data || []),
    ]);

    // v3 — histórico COMPLETO da conta: todos os deals da mesma organização
    // (ganhos/perdidos + motivo), notas e atividades já tentadas em outros
    // deals. É a base da avaliação crítica da atividade atual. Sem organização,
    // cai para os outros deals do mesmo contato.
    let accountDeals: AccountDealRow[] = [];
    let accountNotes: AccountNoteRow[] = [];
    let accountActs: AccountActivityRow[] = [];
    {
      const dealsSel = 'pipedrive_id, title, status, amount, currency, won_date, lost_reason, pipedrive_add_time';
      if (deal.org_pipedrive_id) {
        const [dRes, nRes] = await Promise.all([
          supabase.from('pipedrive_deals').select(dealsSel)
            .eq('client_id', clientId).eq('org_pipedrive_id', deal.org_pipedrive_id)
            .neq('pipedrive_id', deal.pipedrive_id)
            .order('pipedrive_add_time', { ascending: false }).limit(15),
          // Sem filtrar deal: notas org-level têm deal_pipedrive_id nulo e um
          // .neq as derrubaria (null não passa em neq no SQL).
          supabase.from('pipedrive_notes').select('content, user_name, pipedrive_add_time, deal_pipedrive_id')
            .eq('client_id', clientId).eq('org_pipedrive_id', deal.org_pipedrive_id)
            .order('pipedrive_add_time', { ascending: false }).limit(8),
        ]);
        accountDeals = (dRes.data || []) as AccountDealRow[];
        accountNotes = (nRes.data || []) as AccountNoteRow[];
      } else if (deal.person_pipedrive_id) {
        const { data } = await supabase.from('pipedrive_deals').select(dealsSel)
          .eq('client_id', clientId).eq('person_pipedrive_id', deal.person_pipedrive_id)
          .neq('pipedrive_id', deal.pipedrive_id)
          .order('pipedrive_add_time', { ascending: false }).limit(15);
        accountDeals = (data || []) as AccountDealRow[];
      }
      const otherDealIds = accountDeals.map(d => d.pipedrive_id);
      if (otherDealIds.length > 0) {
        const { data } = await supabase.from('pipedrive_activities')
          // `note` junto: o assunto diz que houve uma call, a nota diz o que
          // foi combinado nela. Sem isso a IA repetia pergunta ja respondida.
          .select('subject, type, due_date, done, note, deal_pipedrive_id')
          .eq('client_id', clientId).in('deal_pipedrive_id', otherDealIds)
          .eq('done', true)
          .order('due_date', { ascending: false }).limit(12);
        accountActs = (data || []) as AccountActivityRow[];
      }
    }

    // Canvas: objetivo da etapa + copy da cadência + objeções
    let stageConfig: StageConfigRow | null = null;
    let cadenceSteps: CadenceStepRow[] = [];
    let objections: ObjectionRow[] = [];
    let pipelineStages: PipelineStageRow[] = [];
    if (stage?.pipeline_id) {
      const { data: stagesData } = await supabase
        .from('pipedrive_stages')
        .select('pipedrive_id, name, stage_order')
        .eq('client_id', clientId)
        .eq('pipeline_id', stage.pipeline_id)
        .order('stage_order', { ascending: true });
      pipelineStages = (stagesData || []) as PipelineStageRow[];
    }
    if (stage?.pipeline_id) {
      const { data: canvas } = await supabase
        .from('sales_model_canvas')
        .select('id')
        .eq('client_id', clientId)
        .eq('pipeline_id', stage.pipeline_id)
        .eq('is_active', true)
        .maybeSingle();
      if (canvas) {
        const [cfg, flows, objs] = await Promise.all([
          supabase.from('canvas_stage_config').select('id, objective, exit_validation').eq('canvas_id', canvas.id).eq('pipedrive_stage_id', deal.stage_id).maybeSingle()
            .then((r: QueryResult<StageConfigRow>) => r.data),
          supabase.from('canvas_cadence_flows').select('id').eq('canvas_id', canvas.id).eq('is_active', true)
            .then((r: QueryResult<CadenceFlowRow[]>) => r.data || []),
          supabase.from('canvas_objections').select('objection_text, response_template').eq('canvas_id', canvas.id).order('use_count', { ascending: false }).limit(5)
            .then((r: QueryResult<ObjectionRow[]>) => r.data || []),
        ]);
        stageConfig = cfg;
        objections = objs;
        const flowIds = flows.map(f => f.id);
        if (flowIds.length > 0) {
          const { data: steps } = await supabase
            .from('canvas_cadence_steps')
            .select('day_number, channel, action_type, subject, copy_template, call_script')
            .in('cadence_flow_id', flowIds)
            .order('day_number', { ascending: true })
            .limit(12);
          cadenceSteps = (steps || []) as CadenceStepRow[];
        }
      }
    }

    // ---- Prompt ----
    const bv: BrandVoiceRow = brandVoice || {};
    // Comunicação da SalesOps com clientes finais é SEMPRE em inglês por padrão.
    const language = bv.language || 'en';
    const learnedRules = Array.isArray(bv.learned_rules)
      ? bv.learned_rules.filter(isLearnedRule)
      : [];
    const historyLines = [
      ...historyActs.map(a =>
        `- [atividade${a.done ? ' concluída' : ' aberta'}] ${a.due_date || ''} ${a.subject || a.type || ''}${a.note ? ` — ${stripHtml(String(a.note)).slice(0, 300)}` : ''}`),
      ...notes.map(n =>
        `- [nota] ${(n.pipedrive_add_time || '').slice(0, 10)} ${n.user_name || ''}: ${stripHtml(String(n.content || '')).slice(0, 300)}`),
    ].join('\n');

    // v3 — bloco do histórico completo da conta (base da avaliação crítica)
    const accountDealLines = accountDeals.map(d => {
      const tag = d.status === 'won'
        ? `ganho${d.won_date ? ` em ${String(d.won_date).slice(0, 10)}` : ''}${d.amount ? `, ${d.amount} ${d.currency || ''}` : ''}`
        : d.status === 'lost'
          ? `perdido${d.lost_reason ? `, motivo: ${String(d.lost_reason).slice(0, 120)}` : ''}`
          : `aberto${d.amount ? `, ${d.amount} ${d.currency || ''}` : ''}`;
      return `- [${tag}] ${d.title || 'sem título'}`;
    }).join('\n');
    const accountNoteLines = accountNotes.map(n =>
      `- ${(n.pipedrive_add_time || '').slice(0, 10)} ${n.user_name || ''}: ${stripHtml(String(n.content || '')).slice(0, 200)}`).join('\n');
    const accountActLines = accountActs.map(a => {
      const note = a.note ? ` — ${stripHtml(String(a.note)).slice(0, 220)}` : '';
      return `- ${a.due_date || ''} [${a.type || 'task'}] ${a.subject || ''}${note}`;
    }).join('\n');
    const accountHistoryBlock = `HISTÓRICO COMPLETO DA CONTA${org?.name ? ` (${org.name})` : ''} NO CRM — base da avaliação crítica:
Outros deals desta conta (mais novo primeiro):
${accountDealLines || 'nenhum outro deal — este é o primeiro contato registrado com a conta'}
Notas da conta:
${accountNoteLines || 'nenhuma'}
Atividades já realizadas em outros deals da conta:
${accountActLines || 'nenhuma'}`;

    // Template editável (tabela copilot_prompts; fallback = texto do código).
    // Blocos dinâmicos são montados aqui e injetados nos {{placeholders}}.
    const brandVoiceBlock = [
      bv.tone ? `  Tom: ${bv.tone}.` : '',
      bv.voice_description ? `  Voz: ${bv.voice_description}` : '',
      Array.isArray(bv.dos) && bv.dos.length ? `  Sempre: ${bv.dos.join('; ')}.` : '',
      Array.isArray(bv.donts) && bv.donts.length ? `  Nunca: ${bv.donts.join('; ')}.` : '',
      Array.isArray(bv.example_messages) && bv.example_messages.length
        ? `- Imite o estilo destes exemplos reais da conta:\n${bv.example_messages.filter(isExampleMessage).map(e => `  [${e.channel}] ${e.text}`).join('\n')}`
        : '- Sem exemplos de estilo disponíveis — use tom profissional e humano.',
    ].filter(Boolean).join('\n');

    const learnedRulesBlock = learnedRules.length
      ? `
REGRAS APRENDIDAS COM FEEDBACK DA EQUIPE (obrigatórias, aprovadas pelo gestor):
${learnedRules.map(r => `- ${r.rule}`).join('\n')}
`
      : '';

    // NOME DO LEAD. Na maioria dos deals o "contato" do CRM não é uma pessoa:
    // ou não existe (97% dos deals abertos da Harbor), ou foi criado com o nome
    // da EMPRESA (808 casos só na Northstar, com first_name = a empresa
    // partida ao meio: "Amberson Coffee" / "& Grocer"). Usar isso como nome
    // próprio produz "Oi Amberson Coffee" — pior do que não saudar.
    // Então só tratamos como nome humano o que difere do nome da organização;
    // fora disso, mandamos o modelo procurar no histórico da conversa.
    const orgNameLc = (org?.name || '').trim().toLowerCase();
    const personNameRaw = (person?.name || '').trim();
    const looksLikeCompany =
      !personNameRaw ||
      personNameRaw.startsWith('@') ||
      personNameRaw.toLowerCase() === orgNameLc;
    const leadFirstName = looksLikeCompany ? '' : personNameRaw.split(/\s+/)[0];
    const leadNameBlock = leadFirstName
      ? `- NOME DO LEAD: "${personNameRaw}". Trate por "${leadFirstName}" na saudação. Use o primeiro nome, nunca o nome completo nem o da empresa.`
      : `- NOME DO LEAD: o CRM NÃO tem um nome humano confiável para este deal (o "contato" cadastrado é o nome da empresa, ou não existe). Procure no histórico abaixo (conversa, notas, atividades) o primeiro nome com que a pessoa assinou ou se apresentou e usa ele na saudação. Se não encontrar, abra SEM nome. Nunca use o nome da empresa como se fosse o nome da pessoa.`;

    // ASSINAR COMO: propriedade da CONTA, não de quem está operando.
    //
    // Na Northstar a Casey opera e as mensagens têm que sair como Alex, que é
    // a gestora; no Harbor a Riley opera e assina Alex. Usar o nome de quem
    // está logado era justamente o bug relatado, não a correção — por isso o
    // nome vem de client_brand_voice.sender_name e o usuário autenticado não
    // entra no prompt em lugar nenhum.
    const signAs = String(bv.sender_name || '').trim();
    const signAsFirst = signAs.split(/\s+/)[0] || '';
    const senderBlock = signAs
      ? `- ASSINAR COMO: "${signAs}". Sempre que a mensagem se identificar ou assinar, use "${signAsFirst}". Quem opera a ferramenta NÃO é quem assina: nunca use outro nome. Os exemplos do brand voice, os templates da cadência e a base de conhecimento foram escritos por várias pessoas ao longo do tempo: copie o ESTILO, nunca o nome de quem assina.`
      : '- ASSINATURA: esta conta não definiu com que nome assinar. NÃO se identifique com nome nenhum e NÃO assine a mensagem. Nunca copie o nome de quem assinou os exemplos do brand voice, os templates da cadência ou a base de conhecimento.';

    // Assinatura de e-mail de quem vai enviar, por conta (copilot_email_signatures).
    const { data: sigRow } = await supabase
      .from('copilot_email_signatures')
      .select('signature')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .maybeSingle();
    const signature = (sigRow?.signature || '').trim();
    const signatureBlock = signature
      ? `- ASSINATURA DE E-MAIL (só quando a mensagem for E-MAIL): feche com exatamente este bloco, sem reescrever:\n${signature}\nEm Instagram/WhatsApp NÃO use assinatura.`
      : signAsFirst
        ? `- ASSINATURA DE E-MAIL: não há bloco cadastrado. Feche o e-mail apenas com "${signAsFirst}", sem inventar bloco de assinatura. Em Instagram/WhatsApp NÃO assine.`
        : '- ASSINATURA DE E-MAIL: não há bloco cadastrado e a conta não definiu com que nome assinar. Feche o e-mail sem assinatura, e não invente um nome.';

    // O QUE A CONTA PODE OFERECER: ofertas cadastradas + termos comerciais.
    // Regra dura: a IA usa SÓ o que está aqui. Preço/condição fora desta lista
    // é invenção, e invenção em mensagem comercial vira promessa quebrada.
    const offerLines = (offers || []).map(o => {
      const parts = [o.title].filter(Boolean);
      if (o.description) parts.push(String(o.description).slice(0, 200));
      if (o.terms) parts.push(`condições: ${String(o.terms).slice(0, 200)}`);
      if (o.valid_until) parts.push(`válida até ${o.valid_until}`);
      if (o.status && o.status !== 'active') parts.push(`[${o.status}]`);
      return `- ${parts.join(' — ')}`;
    }).join('\n');
    const termLines = commercialTerms
      ? [
          commercialTerms.moq_value ? `- Pedido mínimo (MOQ): ${commercialTerms.moq_value}${commercialTerms.moq_unit ? ' ' + commercialTerms.moq_unit : ''}` : '',
          commercialTerms.free_shipping_threshold ? `- Frete grátis a partir de: ${commercialTerms.free_shipping_threshold}${commercialTerms.free_shipping_notes ? ' (' + String(commercialTerms.free_shipping_notes).slice(0, 150) + ')' : ''}` : '',
          commercialTerms.notes ? `- Outras condições: ${String(commercialTerms.notes).slice(0, 250)}` : '',
        ].filter(Boolean).join('\n')
      : '';
    const offerBlock = (offerLines || termLines)
      ? `O QUE PODEMOS OFERECER (use SOMENTE o que está aqui; nunca invente preço, desconto, prazo ou condição):
${offerLines || '- nenhuma oferta cadastrada'}
${termLines || ''}
Só cite uma oferta quando ela responder ao momento do lead. Não empurre oferta em toda mensagem.`
      : '- OFERTAS/CONDIÇÕES: nada cadastrado para esta conta. NÃO invente preço, desconto, MOQ ou frete — se o lead perguntar, diga que confirma e volta com o número.';

    // OBJETIVO DESTA MENSAGEM: escolha do AE > objetivo da etapa > neutro.
    // Neutro não significa "sem regra": a trava de oferta continua valendo, é
    // ela que impedia o trial order de aparecer no primeiro DM.
    const intentEscolhido = typeof intent === 'string' && INTENTS[intent] ? intent : null;
    // Guardado separado do efetivo de propósito: é a diferença entre os dois que
    // diz que o AE CORRIGIU o copiloto. Com só o efetivo no banco, "aceitou o
    // automático" e "corrigiu o automático" ficam indistinguíveis, e a correção
    // é o sinal mais valioso que o time produz.
    const intentSugerido = intentDoObjetivo(stageConfig?.objective);
    const intentEfetivo = intentEscolhido ?? intentSugerido;
    const intentAuto = !intentEscolhido;

    // TROCA DE OBJETIVO = FEEDBACK SEM TEXTO. O vendedor leu a mensagem, viu
    // que o copiloto mirou no alvo errado e corrigiu o alvo. Isso carrega a
    // mesma informação de um feedback escrito, então entra no MESMO caminho:
    // vira uma learned_rule candidata, que o gestor aprova antes de valer.
    //
    // O objetivo anterior vem do banco (pela sugestão que está sendo refeita) e
    // não do cliente: é o que de fato gerou a mensagem recusada.
    let intentAnterior: string | null = null;
    let anteriorEncontrada = false;
    let mensagemAnterior = String(previousMessage || '');
    if (replacesSuggestionId) {
      const { data: anterior } = await supabase
        .from('copilot_suggestions')
        .select('intent, suggested_message')
        .eq('id', replacesSuggestionId)
        .maybeSingle();
      if (anterior) {
        anteriorEncontrada = true;
        intentAnterior = anterior.intent ?? null;
        if (!mensagemAnterior) mensagemAnterior = String(anterior.suggested_message || '');
      }
    }
    // Sem texto de feedback: a troca sozinha é o sinal. Vale também quando o
    // anterior não tinha objetivo derivado (o vendedor não corrigiu, ele
    // preencheu), porque isso diz igualmente qual é o alvo certo ali.
    const trocaDeObjetivo = ehTrocaDeObjetivo({
      temFeedbackEscrito: !!feedbackText,
      intentEscolhido,
      anteriorEncontrada,
      intentAnterior,
    });
    const rotuloIntent = (chave: string | null) =>
      (chave && INTENTS[chave]?.label) || 'sem objetivo declarado (seguia só o texto do objetivo da etapa)';
    const modoCorrecao = !!feedbackText || trocaDeObjetivo;
    const intentBlock = `OBJETIVO DESTA MENSAGEM (tem prioridade sobre a cadência e sobre a base de conhecimento):
- ${intentEfetivo
      ? `${INTENTS[intentEfetivo].regra}${intentAuto ? ' (default vindo do objetivo da etapa; o vendedor pode trocar)' : ' (escolhido pelo vendedor para esta mensagem)'}`
      : 'Perseguir o OBJETIVO DA ETAPA exatamente como ele está descrito abaixo. Se a etapa não tiver objetivo configurado, o próximo passo é conseguir uma call.'}
- A mensagem inteira serve a ESSE objetivo. Não pule para o passo seguinte do funil só porque a cadência ou a base de conhecimento descrevem esse passo.
- Oferta, preço, MOQ, amostra, trial order e qualquer condição comercial SÓ entram quando o objetivo acima for apresentar oferta, ou quando o lead pedir isso explicitamente na conversa. Fora desses dois casos, não cite condição comercial nenhuma, nem para "adiantar".`;

    // Contexto que guia a escolha dos trechos da base: quem é, em que etapa
    // está e o que foi dito na conversa.
    const kbBlock = kbRelevantBlock(kbFiles, [
      org?.name || '', person?.name || '', deal.title || '', stage?.name || '',
      String(conversationText || '').slice(0, 1500),
    ].join(' '));

    const template = await getPromptTemplate(supabase, 'copilot-suggest.system', clientId, DEFAULT_SYSTEM_TEMPLATE);
    // O template que vale é o do BANCO (editável na UI), não o do código. Se
    // alguém editar o prompt e apagar um marcador, o bloco correspondente era
    // calculado e simplesmente não entrava — em silêncio. Foi o que aconteceu
    // com nome do lead, ofertas e base de conhecimento: os prompts salvos não
    // tinham os marcadores novos. Aqui garantimos que todo bloco calculado
    // chega ao modelo, esteja o marcador presente ou não.
    const comMarcadoresGarantidos = (tpl: string, blocos: Record<string, string>) => {
      const faltando = Object.entries(blocos)
        .filter(([chave, valor]) => valor && !tpl.includes(`{{${chave}}}`))
        .map(([chave]) => chave);
      if (faltando.length === 0) return tpl;
      console.warn(
        `[copilot-suggest.system] template ativo sem ${faltando.map(c => `{{${c}}}`).join(', ')} — blocos anexados ao fim. Atualize o prompt em /copiloto/prompts.`,
      );
      return `${tpl}\n\n${faltando.map(c => blocos[c]).join('\n')}`;
    };
    const blocosDinamicos = {
      lead_name_block: leadNameBlock,
      sender_block: senderBlock,
      signature_block: signatureBlock,
      offer_block: offerBlock,
      kb_block: kbBlock,
      intent_block: intentBlock,
    };
    const systemPrompt = renderTemplate(comMarcadoresGarantidos(template, blocosDinamicos), {
      language,
      client_name: clientRow?.name || '',
      brand_voice_block: brandVoiceBlock,
      learned_rules_block: learnedRulesBlock,
      ...blocosDinamicos,
    }) + `

AVALIAÇÃO CRÍTICA DA ATIVIDADE ATUAL ("current_activity_assessment", obrigatória):
- Julgue se a ATIVIDADE ATUAL NA FILA ainda é a melhor ação, usando o HISTÓRICO COMPLETO DA CONTA (vendas ganhas/perdidas e motivos, notas e o que já foi tentado).
- "verdict": "keep" quando ela continua sendo a jogada certa; "replace" quando o histórico indica claramente uma ação melhor.
- "rationale": 2-3 frases em pt-BR citando FATOS do histórico (ex.: "já comprou 2x e está parado há 60 dias", "perdemos um deal em maio por preço", "3 cold calls sem resposta — mudar de canal"). Sempre preencha.
- Quando "replace": a "next_activity" que você propõe deve SER a atividade substituta (a jogada melhor), e o rationale explica a troca.
- Sem ATIVIDADE ATUAL NA FILA: use "keep" e o rationale justifica a próxima ação proposta.
- Seja criterioso: "replace" só quando os fatos sustentarem — não troque por preferência de estilo. A decisão é sempre do vendedor; isto é uma recomendação, nunca uma ação.` + (feedbackText
      ? `
MODO CORREÇÃO: o vendedor rejeitou a sugestão anterior. Reescreva a mensagem atendendo ao feedback dele. "learned_rule": destile o feedback em UMA regra geral curta em inglês, reutilizável em futuras mensagens desta conta (ex.: "Never offer discounts unprompted"). Se o feedback for pontual demais para virar regra, retorne string vazia.`
      : trocaDeObjetivo
        ? `
MODO CORREÇÃO POR TROCA DE OBJETIVO: o vendedor rejeitou a sugestão anterior TROCANDO o objetivo da mensagem, de "${rotuloIntent(intentAnterior)}" para "${rotuloIntent(intentEscolhido)}". Ele não escreveu nada: a troca É o feedback. Reescreva a mensagem perseguindo o objetivo novo.
"learned_rule": olhe a ETAPA, o HISTÓRICO e a CONVERSA deste deal e diga o que ali deveria ter indicado "${rotuloIntent(intentEscolhido)}" em vez de "${rotuloIntent(intentAnterior)}". Escreva como UMA regra geral curta em inglês, com a CONDIÇÃO e a ação, no formato "when <situação observável>, aim for <objetivo>" (ex.: "On the first reply in early outreach, aim for a call before qualifying by message"). A regra tem que valer para OUTROS deals na mesma situação, não só para este. Se você não achar na situação um motivo defensável para a troca, retorne string vazia: regra inventada vale menos que regra nenhuma.`
        : '\n"learned_rule": retorne string vazia.');

    const userPrompt = `DEAL: ${deal.title || ''} (etapa: ${stage?.name || deal.stage_id || 'desconhecida'}${deal.amount ? `, valor: ${deal.amount} ${deal.currency || ''}` : ''})
CONTATO: ${person?.name || 'desconhecido'}${person?.primary_email ? ` <${person.primary_email}>` : ''}${org?.name ? ` — empresa: ${org.name}` : ''}
${activity ? `ATIVIDADE ATUAL NA FILA: [${activity.type || 'task'}] ${activity.subject || ''} (vencimento ${activity.due_date || '?'})${activity.note ? ` — ${stripHtml(String(activity.note)).slice(0, 200)}` : ''}` : 'SEM ATIVIDADE ABERTA — este deal precisa de uma próxima ação agendada.'}

OBJETIVO DA ETAPA: ${stageConfig?.objective || 'não configurado'}
CRITÉRIO PARA AVANÇAR: ${stageConfig?.exit_validation || 'não configurado'}

ETAPAS DO PIPELINE (id: nome, em ordem; o deal está em "${stage?.name || '?'}"):
${pipelineStages.length ? pipelineStages.map(s => `- ${s.pipedrive_id}: ${s.name}`).join('\n') : 'não disponível — não sugira mudança de etapa'}

CADÊNCIA CONFIGURADA (templates da conta):
${cadenceSteps.length ? cadenceSteps.map(s => `- Dia ${s.day_number} [${s.channel}/${s.action_type}] ${s.subject || ''}: ${(s.copy_template || s.call_script || '').slice(0, 400)}`).join('\n') : 'nenhuma'}

OBJEÇÕES COMUNS E RESPOSTAS DA CONTA (banco de respostas, NÃO é pauta desta mensagem):
Use uma destas respostas SOMENTE se a objeção correspondente aparecer de fato na conversa acima. Nunca antecipe uma objeção que o lead não fez, e nunca use o conteúdo de uma resposta (preço, amostra, trial order, MOQ) como assunto da mensagem por conta própria.
${objections.length ? objections.map(o => `- se o lead disser "${o.objection_text}" → ${(o.response_template || '').slice(0, 200)}`).join('\n') : 'nenhuma'}

HISTÓRICO RECENTE DO DEAL (mais novo primeiro):
${historyLines || 'sem histórico'}

${accountHistoryBlock}${conversationText ? `

CONVERSA RECENTE (colada pelo vendedor — é o contexto MAIS atual e prevalece sobre o histórico acima; a sugestão deve RESPONDER a esta conversa):
${String(conversationText).slice(0, 6000)}` : ''}${feedbackText ? `

SUGESTÃO ANTERIOR (rejeitada):
${String(previousMessage || '').slice(0, 2000)}

FEEDBACK DO VENDEDOR (corrija a mensagem de acordo):
${String(feedbackText).slice(0, 1000)}` : ''}${trocaDeObjetivo ? `

SUGESTÃO ANTERIOR (rejeitada; foi escrita para o objetivo "${rotuloIntent(intentAnterior)}"):
${mensagemAnterior.slice(0, 2000)}

O QUE O VENDEDOR FEZ: trocou o objetivo para "${rotuloIntent(intentEscolhido)}" e mandou reescrever. Não há texto de feedback; a troca é o feedback.` : ''}`;

    const llmStartedAt = Date.now();
    const gerar = (prompt: string) => fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        thinking: { type: 'adaptive' },
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
        },
        system: systemPrompt,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const response = await gerar(userPrompt);
    const llmLatencyMs = Date.now() - llmStartedAt;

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

    const data = parseAnthropicResponse(await response.json());

    // Acumulado: se houver segunda tentativa (contato sem motivo), os tokens
    // dela entram no MESMO registro — senão o teto mensal contaria menos do
    // que foi gasto de verdade.
    const usage = data.usage || {};
    let inTok = Number(usage.input_tokens || 0);
    let outTok = Number(usage.output_tokens || 0);

    if (data.stop_reason === 'refusal') {
      return new Response(JSON.stringify({ error: 'A IA recusou processar este conteúdo.' }), {
        status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const textBlock = data.content.find(block => block.type === 'text');
    let parsed: SuggestionPayload;
    try {
      parsed = parseSuggestionPayload(JSON.parse(textBlock?.text || ''));
    } catch {
      throw new Error('A IA retornou um formato inválido. Tente novamente.');
    }

    // Uma segunda tentativa por defeito detectado. Uma só: se insistir, o
    // vendedor vê e corrige, e a mensagem fica marcada no trace para a gente
    // saber que a regra escorregou. Os tokens do retry entram no MESMO
    // registro de custo.
    const tentarCorrigir = async (instrucao: string, recusada: string) => {
      try {
        const retry = await gerar(`${userPrompt}

CORREÇÃO OBRIGATÓRIA:
${instrucao}

MENSAGEM RECUSADA (não repita este texto):
${String(recusada).slice(0, 1500)}`);
        if (!retry.ok) return null;
        const retryData = parseAnthropicResponse(await retry.json());
        inTok += Number(retryData.usage?.input_tokens || 0);
        outTok += Number(retryData.usage?.output_tokens || 0);
        const retryText = retryData.content.find(block => block.type === 'text');
        const reparsed = parseSuggestionPayload(JSON.parse(retryText?.text || ''));
        return reparsed?.suggested_message ? reparsed : null;
      } catch (e) {
        console.error('retry falhou; mantendo a mensagem anterior:', e);
        return null;
      }
    };

    // Contato sem motivo ("just checking in" e família).
    let refeitaSemMotivo = false;
    if (parsed && typeof parsed.suggested_message === 'string'
        && SEM_MOTIVO_RE.test(parsed.suggested_message)) {
      const reparsed = await tentarCorrigir(CORRECAO_SEM_MOTIVO, parsed.suggested_message);
      if (reparsed) {
        parsed = reparsed;
        refeitaSemMotivo = true;
      }
    }

    // Paredão de texto no Instagram/WhatsApp. Só troca se a nova for de fato
    // menor: retry que volta maior não pode piorar o que o vendedor recebe.
    let refeitaTamanho = false;
    const canalDeChat = ['instagram', 'whatsapp'].includes(String(parsed?.message_channel || ''));
    if (parsed && typeof parsed.suggested_message === 'string'
        && canalDeChat && excedeChat(parsed.suggested_message)) {
      const reparsed = await tentarCorrigir(CORRECAO_TAMANHO, parsed.suggested_message);
      if (reparsed && reparsed.suggested_message.length < parsed.suggested_message.length) {
        parsed = reparsed;
        refeitaTamanho = true;
      }
    }

    const cost = (inTok / 1e6) * PRICE_IN_PER_MTOK + (outTok / 1e6) * PRICE_OUT_PER_MTOK;
    await supabase.from('ai_usage_log').insert({
      fn: 'copilot-suggest',
      model: MODEL,
      input_tokens: inTok,
      output_tokens: outTok,
      estimated_cost_usd: Number(cost.toFixed(5)),
    });

    // Redes sobre o prompt, na mensagem que vai ao cliente: zero travessão e
    // remetente certo (o modelo copia o nome de quem assinou os templates).
    let nomeRemetenteCorrigido = false;
    if (parsed && typeof parsed.suggested_message === 'string') {
      const semTravessao = stripDashes(parsed.suggested_message);
      const comRemetente = fixSenderName(semTravessao, signAsFirst);
      nomeRemetenteCorrigido = comRemetente !== semTravessao;
      parsed.suggested_message = comRemetente;
    }

    // RF10: só aceita etapa que exista no pipeline e seja diferente da atual
    const suggestedStage = pipelineStages.find(
      s => s.pipedrive_id === String(parsed.suggested_stage_id || '') && s.pipedrive_id !== deal.stage_id,
    );

    // Persiste como rascunho (dono = usuário autenticado)
    const nextActivity = parsed.next_activity || null;
    // v3: avaliação crítica só faz sentido quando há atividade em fila a julgar
    const assessment = activityPipedriveId && parsed.current_activity_assessment?.rationale
      ? {
          verdict: parsed.current_activity_assessment.verdict === 'replace' ? 'replace' : 'keep',
          rationale: String(parsed.current_activity_assessment.rationale).trim(),
        }
      : null;
    const { data: suggestion, error: insertError } = await supabase
      .from('copilot_suggestions')
      .insert({
        client_id: clientId,
        user_id: userId,
        capture_id: captureId || null,
        deal_pipedrive_id: deal.pipedrive_id,
        activity_pipedrive_id: activityPipedriveId ? String(activityPipedriveId) : null,
        situation_summary: parsed.situation_summary || null,
        suggested_message: parsed.suggested_message || null,
        next_activity: nextActivity,
        suggested_stage_id: suggestedStage?.pipedrive_id || null,
        activity_assessment: assessment,
        // Corrente do feedback: o que foi pedido e qual sugestão isto refaz.
        // Sem isso, a tela de qualidade só via "descartada" e "nova", sem
        // conseguir dizer se o pedido do vendedor foi atendido.
        // A troca de objetivo não tem texto, mas é um pedido do vendedor como
        // qualquer outro: registra em palavras para a tela de qualidade
        // conseguir ler pedido -> resultado -> desfecho também nesse caso.
        feedback_text: feedbackText
          ? String(feedbackText).slice(0, 2000)
          : trocaDeObjetivo
            ? `[troca de objetivo] ${rotuloIntent(intentAnterior)} -> ${rotuloIntent(intentEscolhido)}`
            : null,
        replaces_suggestion_id: replacesSuggestionId || null,
        // Objetivo efetivo: o card reabre mostrando o que foi usado, mesmo
        // depois de recarregar a página.
        intent: intentEfetivo,
        // Correção do AE, medível: intent_source='ae' com intent diferente de
        // intent_suggested. Repetida na mesma etapa, aponta para o objetivo da
        // etapa mal cadastrado. stage_id fica congelado aqui porque o deal pode
        // andar depois, e aí agrupar pela etapa atual daria número errado.
        intent_suggested: intentSugerido,
        intent_source: intentEscolhido ? 'ae' : 'auto',
        stage_id: deal.stage_id ? String(deal.stage_id) : null,
        status: 'draft',
      })
      .select()
      .single();
    if (insertError) throw insertError;

    // Trace completo p/ o painel de qualidade (docs/copiloto-qualidade.md)
    await supabase.from('copilot_llm_traces').insert({
      client_id: clientId,
      user_id: userId,
      fn: [
        'copilot-suggest',
        refeitaSemMotivo ? '(refeita: contato sem motivo)' : '',
        refeitaTamanho ? '(refeita: passou do teto do canal)' : '',
        nomeRemetenteCorrigido ? '(nome do remetente corrigido)' : '',
      ].filter(Boolean).join(' '),
      model: MODEL,
      system_prompt: systemPrompt,
      user_prompt: userPrompt,
      response_text: textBlock?.text || null,
      input_tokens: inTok,
      output_tokens: outTok,
      estimated_cost_usd: Number(cost.toFixed(5)),
      latency_ms: llmLatencyMs,
      suggestion_id: suggestion.id,
      capture_id: captureId || null,
    });

    return new Response(
      JSON.stringify({
        suggestion: {
          id: suggestion.id,
          situation_summary: parsed.situation_summary || '',
          suggested_message: parsed.suggested_message || '',
          message_channel: parsed.message_channel || 'other',
          next_activity: nextActivity,
          suggested_stage_id: suggestedStage?.pipedrive_id || null,
          suggested_stage_name: suggestedStage?.name || null,
          stage_change_reason: suggestedStage ? parsed.stage_change_reason || '' : '',
          // Regra candidata sai tanto do feedback escrito quanto da troca de
          // objetivo. Em ambos os casos ela só passa a valer depois que o
          // gestor aprovar no card.
          learned_rule: modoCorrecao ? String(parsed.learned_rule || '').trim() : '',
          activity_assessment: assessment,
          // v4: objetivo usado e se veio do default (para o seletor do card)
          intent: intentEfetivo,
          intent_auto: intentAuto,
        },
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: unknown) {
    console.error('Error in copilot-suggest function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
