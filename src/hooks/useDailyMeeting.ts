// Dados da tela de reunião diária (check-in/check-out).
//
// Monta a fila GLOBAL do time (todas as contas ativas, SDRs e AEs juntos),
// com uma entrada por (pessoa, cliente) habilitada em daily_checkin_settings.
// Tudo é pré-carregado: ninguém digita número na chamada.
//
// Fontes de realizado (idênticas às do check-out atual, para nunca divergir):
//   - Atividades:   pipedrive_activities done=true por due_date (escopo cliente)
//   - Prospecções:  pipedrive_deals em stage ~initial outreach~ com
//                   stage_change_time/add_time no dia (escopo cliente)
//   - Reuniões:     meetings com performer_user_id = pessoa e created_at no dia
//   - Receita (AE): pipedrive_deals won por won_date; funil = pipeline
//                   (1 AE por conta: meta do funil = pipeline_monthly_targets)
//   - Métrica sem vínculo Pipedrive: fallback no checkout digitado
//     (daily_checkin_logs.checkout_custom_goals_achieved)

import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  businessDaysBetween,
  businessWeekOf,
  monthRangeOf,
  lastNBusinessDays,
  toISODate,
  type ISODate,
} from '@/lib/businessDays';
import {
  aeStatus,
  sdrStatus,
  developerStatus,
  type StatusResult,
  STATUS_ORDER,
} from '@/lib/dailyMeetingStatus';
import { getClientCycleIso, hasAnyClientCycle } from '@/lib/clientCycle';
import { parseJsonField } from '@/lib/parseJsonField';
import {
  type DevSubtask,
  type DevTaskStatus,
  isDevTaskEntry,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
} from '@/lib/devSubtasks';
import { type DevMetricDay, loadDevMetricsForDay } from '@/lib/devMetricSources';

export type MeetingMode = 'checkin' | 'checkout';
export type SalesFunction = 'sdr' | 'ae';
// Papel da pessoa na fila da reunião. O dev não tem função comercial; o
// acompanhamento dele é por tarefas (check-in/check-out), não por meta.
export type PersonRole = SalesFunction | 'developer';

export interface SdrMetricVM {
  goalId: string;
  name: string;
  dailyTarget: number;
  todayRealized: number;
  weekRealized: number;
  weekTarget: number;
  weekExpectedToDate: number;
  perDay: Record<ISODate, number>; // realizado por dia
  perDayTarget: Record<ISODate, number>; // meta daquele dia (snapshot do log)
  startDate?: ISODate; // dia em que a meta passou a valer (antes = 0 no histórico)
  subgoals?: SdrMetricVM[]; // submetas: a soma delas = esta meta (pai)
}

export interface SdrVM {
  metrics: SdrMetricVM[];
  last3Days: { date: ISODate; values: number[]; hit: boolean }[];
  avgOfLast3PerMetric: number[];
  avgOfLast3Pct: number | null;
  loggedDays: ISODate[]; // dias (na janela) em que a pessoa tem log
}

export interface AeFunnelVM {
  pipelineId: string;
  name: string;
  monthTarget: number;
  monthRealized: number;
  monthExpectedToDate: number; // meta × (dias úteis decorridos ÷ totais)
  projection: number; // realizado + ritmo recente × dias úteis restantes
  weekRealized: number;
  activitiesDoneToday: number; // atividades concluídas hoje neste funil
  activitiesTodoToday: number; // atividades a fazer hoje neste funil (due hoje, não feitas)
}

export interface AeVM {
  currency: string; // moeda da conta (EUR, USD, BRL…)
  monthTarget: number;
  monthRealized: number;
  monthExpectedToDate: number;
  monthProjection: number;
  remainingBusinessDays: number;
  neededPerDay: number;
  expectedPerDay: number; // meta do mês ÷ dias úteis totais (ritmo necessário)
  todayRealized: number;
  weekTarget: number;
  weekRealized: number;
  weekExpectedToDate: number;
  funnels: AeFunnelVM[];
  activitiesDoneToday: number; // total de atividades concluídas hoje
  activitiesTodoToday: number; // total de atividades a fazer hoje
  // Atividades "do AE": feitas hoje em todos os funis exceto New Clients +
  // New Clients só a partir do estágio "Demonstrated interest".
  aeActionsDoneToday: number;
}

// ---- Developer -------------------------------------------------------------
// Espelha o que o dev registrou no check-out do dia (mesma fonte da aba
// Check-ins): tarefas marcadas feita/não feita + extras, comentários e
// explicação. Os títulos das tarefas já vêm no array do check-out
// (checkout_custom_goals_achieved), então não precisamos rejuntar com o modelo.
export interface DeveloperTaskVM {
  id: string;
  title: string;
  status: DevTaskStatus;
  /** Previsão de conclusão quando a tarefa ficou "em andamento". */
  forecastDate: string | null;
  /** Previsões anteriores — vazio quando nunca foi editada. */
  forecastHistory: string[];
  isExtra: boolean;
  // Recorte do dia dentro do tema da tarefa (ver src/lib/devSubtasks.ts).
  subtasks: DevSubtask[];
  // Janela de tempo que o dev definiu no check-in para concluir a tarefa
  // (HH:MM); null quando não informada. Exibida no detalhamento das feitas.
  startTime: string | null;
  endTime: string | null;
}

// Sugestão que o dev marcou como "concluída" (status done) no dia — creditada
// pelo resolved_by/resolved_at, igual ao Performance dashboard.
export interface DeveloperSuggestionVM {
  id: string;
  content: string;
  pageRoute: string;
  resolvedAt: string | null;
}

export interface DeveloperVM {
  checkedIn: boolean;
  checkedOut: boolean;
  checkinCanAchieve: boolean | null;
  checkinObservation: string | null;
  checkoutComments: string | null;
  checkoutDifferenceExplanation: string | null;
  // Tarefas planejadas no check-in (modo check-in, antes do check-out).
  plannedTasks: {
    id: string;
    title: string;
    subtasks: DevSubtask[];
    forecastDate: string | null;
    forecastHistory: string[];
  }[];
  // Tarefas com resultado do check-out (modo check-out).
  tasks: DeveloperTaskVM[];
  // Métricas da pessoa (somam todas as contas) — ver src/lib/devMetricSources.ts.
  metrics: DevMetricDay[];
  doneCount: number;
  notDoneCount: number;
  resolvedSuggestions: DeveloperSuggestionVM[];
}

export interface ImpedimentVM {
  id: string;
  description: string;
  ownerName: string;
  openedAt: string;
  dueDate: string | null;
}

export interface SupportTicketVM {
  id: string;
  title: string;
  problem: string | null;
  status: string;
  priority: string;
  dealPipedriveId: string | null;
}

// Direcionamento que o gestor configurou para o representante no período.
// Fonte: snapshot do log do dia (o que o rep efetivamente viu, já com edições
// do mesmo dia sincronizadas) com fallback no settings atual.
export interface ManagerGuidance {
  direction: string | null;
  question: string | null;
  answers: { question: string; answer: string }[];
}

export interface PersonEntry {
  key: string; // `${userId}:${clientId}`
  userId: string;
  clientId: string;
  clientName: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: PersonRole;
  status: StatusResult;
  sdr?: SdrVM;
  ae?: AeVM;
  developer?: DeveloperVM;
  impediments: ImpedimentVM[];
  tickets: SupportTicketVM[];
  oneOnOneToday: { id: string; statusColor: string } | null;
  managerGuidance: ManagerGuidance;
}

export interface DailyMeetingData {
  date: ISODate;
  entries: PersonEntry[]; // ordenado: vermelho > amarelo > verde
  holidaysByClient: Record<string, string[]>;
}

// ---------------------------------------------------------------------------

// Os tipos gerados pelo Supabase/Lovable tratam colunas `numeric` como string
// (preservação de precisão) e, às vezes, `boolean` como string. O código sempre
// coage com Number()/truthy, então aceitamos as duas formas — assim a tela não
// quebra quando o Lovable regenera o types.ts.
export interface GoalDef {
  id: string;
  user_id: string;
  client_id: string;
  goal_name: string;
  daily_target: number | string | null;
  monthly_target?: number | string | null;
  is_pipedrive_linked: boolean | string | null;
  pipedrive_metric_type: string | null;
  parent_goal_id?: string | null;
  parent_std_metric?: string | null;
  created_at?: string | null;
}

export type MetricKind = 'activities' | 'prospections' | 'meetings' | 'manual';

export function classifyGoal(goal: GoalDef): MetricKind {
  const t = (goal.pipedrive_metric_type ?? '').toLowerCase();
  if (goal.is_pipedrive_linked && t) {
    if (t.includes('activit') || t.includes('ativ')) return 'activities';
    if (t.includes('prospec')) return 'prospections';
    if (t.includes('meeting') || t.includes('reun')) return 'meetings';
  }
  const n = goal.goal_name.toLowerCase();
  if (/reuni/.test(n)) return 'meetings';
  if (/prospec|prospect/.test(n)) return 'prospections';
  if (/ativ|activit/.test(n)) return 'activities';
  return 'manual';
}

function sumInRange(perDay: Record<ISODate, number>, days: ISODate[]): number {
  return days.reduce((acc, d) => acc + (perDay[d] ?? 0), 0);
}

async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const PAGE = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all;
}

// ---------------------------------------------------------------------------

async function loadDailyMeeting(date: ISODate, mode: MeetingMode): Promise<DailyMeetingData> {
  const week = businessWeekOf(date);
  const month = monthRangeOf(date);
  const [yearNum, monthNum] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
  // Ciclo fiscal por cliente (ex.: Harbor 21→20): o "mês" de cada cliente segue o
  // ciclo que contém hoje, rotulado pelo mês de FECHAMENTO (igual às demais
  // telas). monthOf() refiltra por cliente; as metas e os won são buscados numa
  // janela que cobre o ciclo deslocado (mês atual + próximo).
  const monthOf = (clientId: string) => getClientCycleIso(clientId, date);
  const nextM = monthNum === 12 ? { m: 1, y: yearNum + 1 } : { m: monthNum + 1, y: yearNum };
  const marginMs = 35 * 86400000;
  const cFetchStart = hasAnyClientCycle ? toISODate(new Date(new Date(`${month.start}T00:00:00`).getTime() - marginMs)) : month.start;
  const cFetchEnd = hasAnyClientCycle ? toISODate(new Date(new Date(`${month.end}T00:00:00`).getTime() + marginMs)) : month.end;
  // janela de leitura: do início do mês (ou 10 dias antes da semana, o que
  // vier primeiro) até hoje — cobre últimas 3 entregas, semana e mês.
  const windowStart = month.start < week.start ? month.start : week.start;

  // --- 1. Quem participa: settings habilitados + perfis + clientes ---------
  // Inclui o direcionamento/pergunta que o gestor configurou por rep (fallback
  // quando não há snapshot no log do dia).
  const { data: settings, error: setErr } = await supabase
    .from('daily_checkin_settings')
    .select(
      'user_id, client_id, sales_function, manager_direction, manager_question, override_daily_meetings, override_daily_orders, override_daily_revenue, use_auto_calculated_meetings, use_auto_calculated_orders, use_auto_calculated_revenue',
    )
    // checkin_enabled é boolean no banco, mas o types.ts gerado o tipa como
    // string; o cast mantém o filtro correto em runtime sem brigar com o tsc.
    .eq('checkin_enabled', true as unknown as string);
  if (setErr) throw new Error(setErr.message);
  const pairs = settings ?? [];
  const settingsByPair = new Map(
    pairs.map((p) => [`${p.client_id}:${p.user_id}`, p]),
  );
  if (pairs.length === 0) return { date, entries: [], holidaysByClient: {} };

  const userIds = [...new Set(pairs.map((p) => p.user_id))];
  const clientIds = [...new Set(pairs.map((p) => p.client_id))];

  const [{ data: profiles }, { data: clients }, { data: holidays }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, avatar_url, sales_function, is_active').in('id', userIds),
    supabase.from('clients').select('id, name, is_active, currency').in('id', clientIds),
    supabase
      .from('company_holidays')
      .select('client_id, holiday_date')
      .in('client_id', clientIds)
      .gte('holiday_date', windowStart)
      .lte('holiday_date', cFetchEnd),
  ]);

  // Só pessoas que ainda trabalham na empresa. A tela de Team grava
  // profiles.is_active como string ('false' = desligado); espelhamos a mesma
  // regra (qualquer coisa diferente de false/'false' conta como ativo).
  // Perfil desligado não entra no mapa → o pair correspondente é pulado abaixo
  // pelo guard `if (!profile)`.
  const isActiveProfile = (v: unknown) => v !== false && v !== 'false';
  const profileById = new Map(
    (profiles ?? []).filter((p) => isActiveProfile(p.is_active)).map((p) => [p.id, p]),
  );
  const clientById = new Map((clients ?? []).filter((c) => c.is_active !== false).map((c) => [c.id, c]));
  const holidaysByClient = new Map<string, Set<ISODate>>();
  for (const h of holidays ?? []) {
    if (!holidaysByClient.has(h.client_id)) holidaysByClient.set(h.client_id, new Set());
    holidaysByClient.get(h.client_id)!.add(h.holiday_date);
  }

  // --- 2. Cargas em paralelo ------------------------------------------------
  const [
    goals,
    allocations,
    funnelTargets,
    pipelines,
    wonDeals,
    activities,
    outreachStages,
    meetingsRows,
    logs,
    impediments,
    supportTickets,
    oneOnOnes,
    developerRoleRows,
    resolvedSuggestionRows,
  ] = await Promise.all([
    fetchAll<GoalDef>((f, t) =>
      supabase
        .from('daily_checkin_goals')
        .select('id, user_id, client_id, goal_name, daily_target, is_pipedrive_linked, pipedrive_metric_type, parent_goal_id, parent_std_metric, created_at')
        .eq('is_active', true)
        .is('deleted_at', null)
        .in('client_id', clientIds)
        .order('sort_order')
        .range(f, t),
    ),
    supabase
      .from('user_goal_allocations')
      .select('user_id, client_id, revenue_allocation, monthly_planning!inner(month, year)')
      .in('client_id', clientIds)
      .in('monthly_planning.month', [monthNum, nextM.m])
      .in('monthly_planning.year', [yearNum, nextM.y])
      .then((r) => r.data ?? []),
    supabase
      .from('pipeline_monthly_targets')
      .select('client_id, pipeline_pipedrive_id, revenue_target, month, year')
      .in('client_id', clientIds)
      .in('month', [monthNum, nextM.m])
      .in('year', [yearNum, nextM.y])
      .then((r) => r.data ?? []),
    supabase
      .from('pipedrive_pipelines')
      .select('client_id, pipedrive_id, name')
      .in('client_id', clientIds)
      .then((r) => r.data ?? []),
    fetchAll<{ client_id: string; amount: number | null; won_date: string | null; pipeline_id: string | null }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('client_id, amount, won_date, pipeline_id')
        .in('client_id', clientIds)
        .eq('status', 'won')
        .gte('won_date', cFetchStart)
        .lte('won_date', cFetchEnd)
        .range(f, t),
    ),
    fetchAll<{ client_id: string; due_date: string | null }>((f, t) =>
      supabase
        .from('pipedrive_activities')
        .select('client_id, due_date')
        .in('client_id', clientIds)
        .eq('done', true)
        .gte('due_date', windowStart)
        .lte('due_date', date)
        .range(f, t),
    ),
    supabase
      .from('pipedrive_stages')
      .select('client_id, pipedrive_id')
      .in('client_id', clientIds)
      .ilike('name', '%initial outreach%')
      .then((r) => r.data ?? []),
    fetchAll<{ client_id: string; performer_user_id: string | null; created_at: string }>((f, t) =>
      supabase
        .from('meetings')
        .select('client_id, performer_user_id, created_at')
        .in('client_id', clientIds)
        .gte('created_at', `${windowStart}T00:00:00`)
        .lte('created_at', `${date}T23:59:59`)
        .range(f, t),
    ),
    fetchAll<{
      user_id: string;
      client_id: string;
      log_date: string;
      checkin_at: string | null;
      checkout_at: string | null;
      checkin_can_achieve: boolean | string | null;
      checkin_observation: string | null;
      checkout_comments: string | null;
      checkout_difference_explanation: string | null;
      priorities: unknown;
      checkout_custom_goals_achieved: unknown;
      custom_goals_targets: unknown;
      manager_direction: string | null;
      manager_question: string | null;
      manager_questions_answers: unknown;
      daily_meetings_target: number | string | null;
      daily_orders_target: number | string | null;
      daily_revenue_target: number | string | null;
      checkout_meetings_achieved: number | string | null;
      checkout_orders_achieved: number | string | null;
      checkout_revenue_achieved: number | string | null;
    }>((f, t) =>
      supabase
        .from('daily_checkin_logs')
        .select(
          'user_id, client_id, log_date, checkin_at, checkout_at, checkin_can_achieve, checkin_observation, checkout_comments, checkout_difference_explanation, priorities, checkout_custom_goals_achieved, custom_goals_targets, manager_direction, manager_question, manager_questions_answers, daily_meetings_target, daily_orders_target, daily_revenue_target, checkout_meetings_achieved, checkout_orders_achieved, checkout_revenue_achieved',
        )
        .in('client_id', clientIds)
        .gte('log_date', windowStart)
        .lte('log_date', date)
        .range(f, t),
    ),
    supabase
      .from('impediments')
      .select('id, user_id, client_id, description, owner_name, opened_at, due_date')
      .in('client_id', clientIds)
      .is('resolved_at', null)
      .order('opened_at')
      .then((r) => r.data ?? []),
    (supabase as any)
      .from('support_tickets')
      .select('id, client_id, title, problem, status, priority, assigned_to, deal_pipedrive_id')
      .in('client_id', clientIds)
      .in('status', ['open', 'in_progress', 'waiting_client'])
      .then((r: any) => r.data ?? []),
    supabase
      .from('one_on_one_requests')
      .select('id, user_id, client_id, status_color')
      .in('client_id', clientIds)
      .eq('request_date', date)
      .then((r) => r.data ?? []),
    // Quem é developer (mesma fonte do check-in: user_roles.role='developer').
    supabase
      .from('user_roles')
      .select('user_id, role')
      .in('user_id', userIds)
      .eq('role', 'developer')
      .then((r) => (r.data ?? []) as { user_id: string; role: string }[]),
    // Sugestões marcadas como concluídas (done) por essas pessoas no dia —
    // creditadas pelo resolved_by/resolved_at, igual ao Performance dashboard.
    supabase
      .from('suggestions')
      .select('id, content, page_route, resolved_by, resolved_at')
      .eq('status', 'done')
      .in('resolved_by', userIds)
      .gte('resolved_at', `${date}T00:00:00`)
      .lte('resolved_at', `${date}T23:59:59`)
      .then(
        (r) =>
          (r.data ?? []) as {
            id: string;
            content: string;
            page_route: string;
            resolved_by: string | null;
            resolved_at: string | null;
          }[],
      ),
  ]);

  // Índices de developer: quem é dev e suas sugestões concluídas hoje.
  const developerIds = new Set(developerRoleRows.map((r) => r.user_id));
  const resolvedSuggestionsByUser = new Map<string, DeveloperSuggestionVM[]>();
  for (const s of resolvedSuggestionRows) {
    if (!s.resolved_by) continue;
    const list = resolvedSuggestionsByUser.get(s.resolved_by) ?? [];
    list.push({
      id: s.id,
      content: s.content,
      pageRoute: s.page_route,
      resolvedAt: s.resolved_at,
    });
    resolvedSuggestionsByUser.set(s.resolved_by, list);
  }

  // Métricas do dia de cada developer. São da PESSOA (somam todas as contas),
  // então são carregadas por usuário, não por par usuário+conta. Falhar aqui não
  // pode derrubar a reunião inteira — a pessoa só fica sem a linha de métricas.
  const devMetricsByUser = new Map<string, DevMetricDay[]>();
  await Promise.all(
    [...developerIds].map(async (devUserId) => {
      try {
        devMetricsByUser.set(devUserId, await loadDevMetricsForDay(devUserId, date));
      } catch (e) {
        console.error('Erro ao carregar métricas do developer na reunião diária:', e);
      }
    }),
  );

  // --- 3. Prospecções: deals em initial outreach movidos/criados por dia ----
  const outreachByClient = new Map<string, string[]>();
  for (const s of outreachStages) {
    if (!outreachByClient.has(s.client_id)) outreachByClient.set(s.client_id, []);
    outreachByClient.get(s.client_id)!.push(s.pipedrive_id);
  }
  const prospectionDeals: { client_id: string; pipedrive_stage_change_time: string | null; pipedrive_add_time: string | null }[] = [];
  for (const [clientId, stageIds] of outreachByClient) {
    const rows = await fetchAll<{ client_id: string; pipedrive_stage_change_time: string | null; pipedrive_add_time: string | null }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('client_id, pipedrive_stage_change_time, pipedrive_add_time')
        .eq('client_id', clientId)
        .in('stage_id', stageIds)
        .range(f, t),
    );
    prospectionDeals.push(...rows);
  }

  // --- 4. Índices por (cliente[, usuário]) e dia -----------------------------
  const activityCount = new Map<string, Record<ISODate, number>>(); // client -> day -> n
  for (const a of activities) {
    if (!a.due_date) continue;
    const rec = activityCount.get(a.client_id) ?? {};
    rec[a.due_date] = (rec[a.due_date] ?? 0) + 1;
    activityCount.set(a.client_id, rec);
  }

  const prospectionCount = new Map<string, Record<ISODate, number>>();
  for (const d of prospectionDeals) {
    const t = d.pipedrive_stage_change_time ?? d.pipedrive_add_time;
    if (!t) continue;
    const day = toISODate(new Date(t));
    const rec = prospectionCount.get(d.client_id) ?? {};
    rec[day] = (rec[day] ?? 0) + 1;
    prospectionCount.set(d.client_id, rec);
  }

  const meetingCount = new Map<string, Record<ISODate, number>>(); // `${client}:${user}`
  for (const m of meetingsRows) {
    if (!m.performer_user_id) continue;
    const key = `${m.client_id}:${m.performer_user_id}`;
    const day = toISODate(new Date(m.created_at));
    const rec = meetingCount.get(key) ?? {};
    rec[day] = (rec[day] ?? 0) + 1;
    meetingCount.set(key, rec);
  }

  // Realizado/meta vêm do daily_checkin_logs — a fonte de verdade do time (o
  // que o rep confirmou no check-out por dia), NÃO um recálculo do Pipedrive.
  const manualByGoal = new Map<string, Record<ISODate, number>>(); // goalId -> day -> achieved
  const customTargetByGoal = new Map<string, Record<ISODate, number>>(); // goalId -> day -> meta do dia
  // metas padrão por pessoa: achieved e target por dia (keyed por client:user)
  type StdMap = Record<ISODate, number>;
  const stdAchieved = new Map<string, { meetings: StdMap; orders: StdMap; revenue: StdMap }>();
  const stdTarget = new Map<string, { meetings: StdMap; orders: StdMap; revenue: StdMap }>();
  const loggedDays = new Map<string, Set<ISODate>>(); // pares com log naquele dia
  const logToday = new Map<string, (typeof logs)[number]>(); // snapshot do dia (direcionamento)
  const ensure = (m: Map<string, { meetings: StdMap; orders: StdMap; revenue: StdMap }>, k: string) => {
    let v = m.get(k);
    if (!v) { v = { meetings: {}, orders: {}, revenue: {} }; m.set(k, v); }
    return v;
  };
  for (const log of logs) {
    const pairKey = `${log.client_id}:${log.user_id}`;
    // JSONB chega como STRING via PostgREST nesta coluna — parseJsonField cobre
    // os dois casos (string ou array já parseado). Sem isso o FUP zerava.
    const achieved = parseJsonField<{ id?: string; achieved?: number }>(log.checkout_custom_goals_achieved);
    for (const g of achieved) {
      if (!g?.id) continue;
      const rec = manualByGoal.get(g.id) ?? {};
      rec[log.log_date] = Number(g.achieved ?? 0);
      manualByGoal.set(g.id, rec);
    }
    // meta por dia das metas custom (snapshot do log) — para o "bateu" usar a
    // meta daquele dia, não a meta atual.
    const targetsSnap = parseJsonField<{ id?: string; daily_target?: number | string }>(log.custom_goals_targets);
    for (const tsnap of targetsSnap) {
      if (!tsnap?.id) continue;
      const rec = customTargetByGoal.get(tsnap.id) ?? {};
      rec[log.log_date] = Number(tsnap.daily_target ?? 0);
      customTargetByGoal.set(tsnap.id, rec);
    }
    const a = ensure(stdAchieved, pairKey);
    a.meetings[log.log_date] = Number(log.checkout_meetings_achieved ?? 0);
    a.orders[log.log_date] = Number(log.checkout_orders_achieved ?? 0);
    a.revenue[log.log_date] = Number(log.checkout_revenue_achieved ?? 0);
    const tg = ensure(stdTarget, pairKey);
    tg.meetings[log.log_date] = Number(log.daily_meetings_target ?? 0);
    tg.orders[log.log_date] = Number(log.daily_orders_target ?? 0);
    tg.revenue[log.log_date] = Number(log.daily_revenue_target ?? 0);
    if (!loggedDays.has(pairKey)) loggedDays.set(pairKey, new Set());
    loggedDays.get(pairKey)!.add(log.log_date);
    if (log.log_date === date) logToday.set(pairKey, log);
  }

  // Resolve o direcionamento do gestor para a pessoa: snapshot do log de hoje
  // (o que o rep viu, com edições do mesmo dia já sincronizadas pelo gestor) e,
  // na ausência, o settings atual. As respostas vêm só do log.
  function managerGuidanceFor(clientId: string, userId: string): ManagerGuidance {
    const pairKey = `${clientId}:${userId}`;
    const log = logToday.get(pairKey);
    const cfg = settingsByPair.get(pairKey);
    const rawAnswers = log?.manager_questions_answers;
    const answers = Array.isArray(rawAnswers)
      ? (rawAnswers as { question?: string; answer?: string }[])
          .filter((a) => a?.answer)
          .map((a) => ({ question: a.question ?? '', answer: a.answer ?? '' }))
      : [];
    return {
      direction: log?.manager_direction ?? cfg?.manager_direction ?? null,
      question: log?.manager_question ?? cfg?.manager_question ?? null,
      answers,
    };
  }

  const wonByClient = new Map<string, { amount: number; won_date: string; pipeline_id: string | null }[]>();
  for (const d of wonDeals) {
    if (!d.won_date) continue;
    if (!wonByClient.has(d.client_id)) wonByClient.set(d.client_id, []);
    wonByClient.get(d.client_id)!.push({ amount: Number(d.amount ?? 0), won_date: d.won_date, pipeline_id: d.pipeline_id });
  }

  const pipelineName = new Map<string, string>(); // `${client}:${pipelineId}` -> nome
  for (const p of pipelines) pipelineName.set(`${p.client_id}:${p.pipedrive_id}`, p.name);

  const revenueAllocation = new Map<string, number>(); // `${client}:${user}` -> alocação
  for (const a of allocations as { user_id: string; client_id: string; revenue_allocation: number | null }[]) {
    revenueAllocation.set(`${a.client_id}:${a.user_id}`, Number(a.revenue_allocation ?? 0));
  }

  // --- Atividades de HOJE por funil (para o card do AE) ---------------------
  // atividade -> deal (deal_pipedrive_id) -> pipeline. Conta feitas (done) e a
  // fazer (não done) com vencimento hoje, por (cliente, pipeline).
  const aeActByFunnel = new Map<string, { done: number; todo: number }>(); // `${client}:${pipeline}`
  const todayActs = await fetchAll<{ client_id: string; deal_pipedrive_id: string | null; done: boolean | null }>(
    (f, t) =>
      supabase
        .from('pipedrive_activities')
        .select('client_id, deal_pipedrive_id, done')
        .in('client_id', clientIds)
        .eq('due_date', date)
        .range(f, t),
  );
  const dealIds = [...new Set(todayActs.map((a) => a.deal_pipedrive_id).filter(Boolean))] as string[];
  const dealPipeline = new Map<string, string>(); // `${client}:${dealId}` -> pipelineId
  const dealStage = new Map<string, string>(); // `${client}:${dealId}` -> stageId
  if (dealIds.length > 0) {
    const dealRows = await fetchAll<{ client_id: string; pipedrive_id: string; pipeline_id: string | null; stage_id: string | null }>(
      (f, t) =>
        supabase
          .from('pipedrive_deals')
          .select('client_id, pipedrive_id, pipeline_id, stage_id')
          .in('client_id', clientIds)
          .in('pipedrive_id', dealIds)
          .range(f, t),
    );
    for (const d of dealRows) {
      if (d.pipeline_id) dealPipeline.set(`${d.client_id}:${d.pipedrive_id}`, d.pipeline_id);
      if (d.stage_id) dealStage.set(`${d.client_id}:${d.pipedrive_id}`, d.stage_id);
    }
  }
  for (const a of todayActs) {
    if (!a.deal_pipedrive_id) continue;
    const pipe = dealPipeline.get(`${a.client_id}:${a.deal_pipedrive_id}`);
    if (!pipe) continue;
    const key = `${a.client_id}:${pipe}`;
    const rec = aeActByFunnel.get(key) ?? { done: 0, todo: 0 };
    if (a.done) rec.done += 1;
    else rec.todo += 1;
    aeActByFunnel.set(key, rec);
  }

  // --- Atividades "do AE" (regra): conta as feitas hoje em TODOS os funis
  //     exceto New Clients; no New Clients, só as de deals em estágio
  //     "Demonstrated interest" em diante (stage_order >= o desse estágio).
  const stageRows = await fetchAll<{ client_id: string; pipeline_id: string | null; pipedrive_id: string; stage_order: number | null; name: string | null }>(
    (f, t) =>
      supabase
        .from('pipedrive_stages')
        .select('client_id, pipeline_id, pipedrive_id, stage_order, name')
        .in('client_id', clientIds)
        .range(f, t),
  );
  const stageOrderById = new Map<string, number>(); // `${client}:${stageId}` -> order
  const newClientsPipe = new Map<string, string>(); // client -> pipelineId New Clients
  const interestOrder = new Map<string, number>(); // client -> ordem do "Demonstrated interest"
  for (const s of stageRows) {
    stageOrderById.set(`${s.client_id}:${s.pipedrive_id}`, Number(s.stage_order ?? 0));
  }
  for (const p of pipelines as { client_id: string; pipedrive_id: string; name: string }[]) {
    if (/new\s*client/i.test(p.name ?? '')) newClientsPipe.set(p.client_id, p.pipedrive_id);
  }
  for (const s of stageRows) {
    if (
      s.pipeline_id &&
      newClientsPipe.get(s.client_id) === s.pipeline_id &&
      /demonstrated\s*interest|demonstrou\s*interesse/i.test(s.name ?? '')
    ) {
      interestOrder.set(s.client_id, Number(s.stage_order ?? 0));
    }
  }
  const aeActionsDone = new Map<string, number>(); // client -> atividades do AE feitas hoje
  for (const a of todayActs) {
    if (!a.done || !a.deal_pipedrive_id) continue;
    const pipe = dealPipeline.get(`${a.client_id}:${a.deal_pipedrive_id}`);
    if (!pipe) continue;
    const isNew = newClientsPipe.get(a.client_id) === pipe;
    if (isNew) {
      const stageId = dealStage.get(`${a.client_id}:${a.deal_pipedrive_id}`);
      const order = stageId != null ? stageOrderById.get(`${a.client_id}:${stageId}`) : undefined;
      const threshold = interestOrder.get(a.client_id);
      if (order == null || threshold == null || order < threshold) continue;
    }
    aeActionsDone.set(a.client_id, (aeActionsDone.get(a.client_id) ?? 0) + 1);
  }

  // --- 5. Monta a entrada de cada pessoa ------------------------------------
  const entries: PersonEntry[] = [];

  for (const pair of pairs) {
    const profile = profileById.get(pair.user_id);
    const client = clientById.get(pair.client_id);
    if (!profile || !client) continue;

    const holidaySet = holidaysByClient.get(pair.client_id) ?? new Set<ISODate>();
    // Mês do cliente = ciclo fiscal (Harbor 21→20); mês de fechamento rotula a meta.
    const cMonth = monthOf(pair.client_id);
    const cEndMonth = Number(cMonth.end.slice(5, 7));
    const cEndYear = Number(cMonth.end.slice(0, 4));
    const weekDays = businessDaysBetween(week.start, week.end, holidaySet);
    const monthDays = businessDaysBetween(cMonth.start, cMonth.end, holidaySet);
    // No check-in o dia ainda não conta como decorrido; no check-out conta.
    const elapsedCut = mode === 'checkout' ? date : date < week.start ? week.start : date;
    const weekElapsed = businessDaysBetween(week.start, elapsedCut, holidaySet).filter(
      (d) => mode === 'checkout' || d < date,
    );
    const monthElapsed = businessDaysBetween(cMonth.start, elapsedCut, holidaySet).filter(
      (d) => mode === 'checkout' || d < date,
    );
    const remainingMonthDays = businessDaysBetween(date, cMonth.end, holidaySet).length;
    const remainingWeekDays = businessDaysBetween(date, week.end, holidaySet).length;
    const last3 = lastNBusinessDays(date, 3, holidaySet);

    const cfgRole = settingsByPair.get(`${pair.client_id}:${pair.user_id}`);
    // função: developer (user_roles) tem prioridade — o acompanhamento dele é
    // por tarefas, não por meta comercial. Senão: override por conta (settings)
    // → função do perfil → inferência (tem alocação de receita no mês = AE).
    const role: PersonRole = developerIds.has(pair.user_id)
      ? 'developer'
      : ((cfgRole?.sales_function as SalesFunction | null) ??
          (profile.sales_function as SalesFunction | null)) ??
        ((revenueAllocation.get(`${pair.client_id}:${pair.user_id}`) ?? 0) > 0 ? 'ae' : 'sdr');

    const personImpediments: ImpedimentVM[] = impediments
      .filter((i) => i.user_id === pair.user_id && i.client_id === pair.client_id)
      .map((i) => ({
        id: i.id,
        description: i.description,
        ownerName: i.owner_name,
        openedAt: i.opened_at,
        dueDate: i.due_date,
      }));

    // Tickets de suporte atribuídos a esta pessoa nesta conta (abertos).
    const personTickets: SupportTicketVM[] = (supportTickets as any[])
      .filter((t) => t.assigned_to === pair.user_id && t.client_id === pair.client_id)
      .map((t) => ({
        id: t.id,
        title: t.title,
        problem: t.problem ?? null,
        status: t.status,
        priority: t.priority,
        dealPipedriveId: t.deal_pipedrive_id ?? null,
      }));

    const oneOnOne = oneOnOnes.find(
      (o) => o.user_id === pair.user_id && o.client_id === pair.client_id,
    );

    // ---- Developer ----
    // Espelha o check-out do dia (tarefas feita/não feita + extras) e as
    // sugestões que o dev concluiu hoje. Mesma fonte da aba Check-ins.
    if (role === 'developer') {
      const log = logToday.get(`${pair.client_id}:${pair.user_id}`);
      const checkedIn = !!log?.checkin_at;
      const checkedOut = !!log?.checkout_at;

      const achievedRaw = parseJsonField<{
        id?: string;
        title?: string;
        status?: string;
        is_extra?: boolean;
        start_time?: string | null;
        end_time?: string | null;
      }>(log?.checkout_custom_goals_achieved ?? null);
      // Normaliza 'HH:MM:SS' (ou 'HH:MM') do banco para o 'HH:MM' exibido.
      const toHHMM = (v?: string | null): string | null =>
        v ? String(v).slice(0, 5) : null;
      const tasks: DeveloperTaskVM[] = achievedRaw
        .filter(isDevTaskEntry)
        .filter((t) => t?.id)
        .map((t) => ({
          id: String(t.id),
          title: t.title ?? '',
          status: parseTaskStatus(t.status),
          forecastDate: (t as { forecast_date?: string | null }).forecast_date ?? null,
          forecastHistory: parseForecastHistory((t as { forecast_history?: unknown }).forecast_history),
          isExtra: !!t.is_extra,
          startTime: toHHMM(t.start_time),
          endTime: toHHMM(t.end_time),
          subtasks: parseSubtasks((t as { subtasks?: unknown }).subtasks),
        }));
      const doneCount = tasks.filter((t) => t.status === 'done').length;
      // "Não concluídas" agrega não feitas E em andamento: o total do card
      // (done + notDone) precisa fechar com o número de tarefas, e a cor do
      // status na fila continua valendo como antes de existir o laranja.
      const notDoneCount = tasks.filter((t) => t.status !== 'done').length;

      const plannedTasks = parseJsonField<{
        id?: string;
        title?: string;
        subtasks?: unknown;
        forecast_date?: string | null;
        forecast_history?: unknown;
      }>(log?.priorities ?? null)
        .filter((p) => p?.id)
        .map((p) => {
          // A previsão pode ter sido ajustada no check-out depois de definida de
          // manhã. A mais recente vence nas duas visões, senão o modo check-in
          // mostraria um prazo que já não vale.
          const fromCheckout = tasks.find((t) => t.id === String(p.id));
          const hasCheckoutForecast = !!fromCheckout?.forecastDate;
          return {
            id: String(p.id),
            title: p.title ?? '',
            subtasks: parseSubtasks(p.subtasks),
            forecastDate: hasCheckoutForecast
              ? fromCheckout!.forecastDate
              : (p.forecast_date ?? null),
            forecastHistory: hasCheckoutForecast
              ? fromCheckout!.forecastHistory
              : parseForecastHistory(p.forecast_history),
          };
        });

      const canAchieve =
        log?.checkin_can_achieve === true || log?.checkin_can_achieve === 'true'
          ? true
          : log?.checkin_can_achieve === false || log?.checkin_can_achieve === 'false'
            ? false
            : null;

      const status = developerStatus({ mode, checkedIn, checkedOut, doneCount, notDoneCount });

      entries.push({
        key: `${pair.user_id}:${pair.client_id}`,
        userId: pair.user_id,
        clientId: pair.client_id,
        clientName: client.name,
        name: profile.full_name ?? profile.email,
        email: profile.email,
        avatarUrl: profile.avatar_url,
        role,
        status,
        developer: {
          checkedIn,
          checkedOut,
          checkinCanAchieve: canAchieve,
          checkinObservation: log?.checkin_observation ?? null,
          checkoutComments: log?.checkout_comments ?? null,
          checkoutDifferenceExplanation: log?.checkout_difference_explanation ?? null,
          plannedTasks,
          tasks,
          metrics: devMetricsByUser.get(pair.user_id) ?? [],
          doneCount,
          notDoneCount,
          resolvedSuggestions: resolvedSuggestionsByUser.get(pair.user_id) ?? [],
        },
        impediments: personImpediments,
        tickets: personTickets,
        oneOnOneToday: oneOnOne ? { id: oneOnOne.id, statusColor: oneOnOne.status_color } : null,
        managerGuidance: managerGuidanceFor(pair.client_id, pair.user_id),
      });
      continue;
    }

    if (role === 'ae') {
      // Metas do funil pelo mês de FECHAMENTO do ciclo do cliente (Harbor → mês 7).
      const targets = funnelTargets.filter(
        (t) => t.client_id === pair.client_id && Number(t.month) === cEndMonth && Number(t.year) === cEndYear,
      );
      // Won dentro do ciclo do cliente (não do mês de calendário).
      const won = (wonByClient.get(pair.client_id) ?? []).filter(
        (w) => w.won_date >= cMonth.start && w.won_date <= cMonth.end,
      );
      const targetPipelineIds = new Set(targets.map((t) => t.pipeline_pipedrive_id));

      // Projeção por run-rate: realizado mantendo o ritmo médio até o fim do mês.
      const project = (realized: number) =>
        monthElapsed.length > 0 && monthDays.length > 0
          ? (realized / monthElapsed.length) * monthDays.length
          : realized;
      const funnelExpected = (target: number) =>
        monthDays.length > 0 ? (target * monthElapsed.length) / monthDays.length : 0;

      // Funis exibidos = os que têm meta + os que tiveram receita ganha no
      // período sem meta cadastrada (entram com meta 0). Sem isso a receita
      // desses funis sumia do total e a apresentação divergia do Dashboard,
      // que soma todos os funis.
      const extraPipelineIds = [
        ...new Set(
          won
            .filter((w) => w.amount > 0 && w.pipeline_id && !targetPipelineIds.has(w.pipeline_id))
            .map((w) => w.pipeline_id as string),
        ),
      ];
      const funnelSpecs: { pipelineId: string; target: number }[] = [
        ...targets.map((t) => ({
          pipelineId: t.pipeline_pipedrive_id,
          target: Number(t.revenue_target ?? 0),
        })),
        ...extraPipelineIds.map((pipelineId) => ({ pipelineId, target: 0 })),
      ];

      const funnels: AeFunnelVM[] = funnelSpecs.map((spec) => {
        const inFunnel = won.filter((w) => w.pipeline_id === spec.pipelineId);
        const fRealized = inFunnel.reduce((acc, w) => acc + w.amount, 0);
        const act = aeActByFunnel.get(`${pair.client_id}:${spec.pipelineId}`) ?? { done: 0, todo: 0 };
        return {
          pipelineId: spec.pipelineId,
          name: pipelineName.get(`${pair.client_id}:${spec.pipelineId}`) ?? spec.pipelineId,
          monthTarget: spec.target,
          monthRealized: fRealized,
          monthExpectedToDate: funnelExpected(spec.target),
          projection: project(fRealized),
          weekRealized: inFunnel
            .filter((w) => w.won_date >= week.start && w.won_date <= week.end)
            .reduce((acc, w) => acc + w.amount, 0),
          activitiesDoneToday: act.done,
          activitiesTodoToday: act.todo,
        };
      });

      // Todo deal ganho entra no total: os funis sem meta agora têm linha
      // própria, então a soma das linhas continua batendo com o total.
      const scoped = won;
      const monthTarget = funnels.reduce((acc, f) => acc + f.monthTarget, 0);
      const monthRealized = scoped.reduce((acc, w) => acc + w.amount, 0);
      const todayRealized = scoped.filter((w) => w.won_date === date).reduce((acc, w) => acc + w.amount, 0);
      const weekRealized = scoped
        .filter((w) => w.won_date >= week.start && w.won_date <= week.end)
        .reduce((acc, w) => acc + w.amount, 0);

      const weekTarget = monthDays.length > 0 ? (monthTarget * weekDays.length) / monthDays.length : 0;
      const weekExpectedToDate = weekDays.length > 0 ? (weekTarget * weekElapsed.length) / weekDays.length : 0;
      const monthExpectedToDate = monthDays.length > 0 ? (monthTarget * monthElapsed.length) / monthDays.length : 0;
      const neededPerDay = remainingMonthDays > 0 ? Math.max(0, monthTarget - monthRealized) / remainingMonthDays : 0;
      const expectedPerDay = monthDays.length > 0 ? monthTarget / monthDays.length : 0;
      const monthProjection = project(monthRealized);
      const historicalDailyAvg = monthElapsed.length > 0 ? monthRealized / monthElapsed.length : null;
      // Totais de atividades de hoje (soma dos funis com meta).
      const aeActTotals = funnels.reduce(
        (acc, f) => ({ done: acc.done + f.activitiesDoneToday, todo: acc.todo + f.activitiesTodoToday }),
        { done: 0, todo: 0 },
      );

      const status = aeStatus({
        weekRealized,
        weekExpectedToDate,
        monthRealized,
        monthExpectedToDate,
        neededPerRemainingDay: neededPerDay,
        historicalDailyAvg,
      });

      entries.push({
        key: `${pair.user_id}:${pair.client_id}`,
        userId: pair.user_id,
        clientId: pair.client_id,
        clientName: client.name,
        name: profile.full_name ?? profile.email,
        email: profile.email,
        avatarUrl: profile.avatar_url,
        role,
        status,
        ae: {
          currency: (client as { currency?: string | null }).currency ?? 'BRL',
          monthTarget,
          monthRealized,
          monthExpectedToDate,
          monthProjection,
          remainingBusinessDays: remainingMonthDays,
          neededPerDay,
          expectedPerDay,
          todayRealized,
          weekTarget,
          weekRealized,
          weekExpectedToDate,
          funnels,
          activitiesDoneToday: aeActTotals.done,
          activitiesTodoToday: aeActTotals.todo,
          aeActionsDoneToday: aeActionsDone.get(pair.client_id) ?? 0,
        },
        impediments: personImpediments,
        tickets: personTickets,
        oneOnOneToday: oneOnOne ? { id: oneOnOne.id, statusColor: oneOnOne.status_color } : null,
        managerGuidance: managerGuidanceFor(pair.client_id, pair.user_id),
      });
      continue;
    }

    // ---- SDR ----
    // Metas: as 3 padrão vêm do settings do gestor (override_daily_*); as demais
    // de daily_checkin_goals. Realizado por dia: daily_checkin_logs
    // (checkout_*_achieved) — a fonte de verdade do time, igual ao check-out.
    const pk = `${pair.client_id}:${pair.user_id}`;
    const cfg = settingsByPair.get(pk);
    const ach = stdAchieved.get(pk) ?? { meetings: {}, orders: {}, revenue: {} };
    const tgt = stdTarget.get(pk) ?? { meetings: {}, orders: {}, revenue: {} };

    // Meta efetiva da métrica padrão, honrando a config do gestor:
    //  - auto-cálculo OFF (override manual): vale o override (0/null = não exibe);
    //  - auto-cálculo ON: vale o target do log de hoje; na ausência, o último
    //    target gravado no log (evita pegar valor histórico velho quando o
    //    gestor zerou manualmente — era esse o bug do "Leads Validados 20").
    const lastTargetOf = (map: StdMap): number => {
      const days = Object.keys(map).filter((d) => (map[d] ?? 0) > 0).sort();
      return days.length ? map[days[days.length - 1]] : 0;
    };
    const isAuto = (v: unknown) => v === true || v === 'true';
    // Prioriza o que o GESTOR CONFIGUROU NO CHECK-IN do dia (snapshot do log,
    // map[date]); só cai para auto-cálculo/override quando o check-in não definiu.
    // Assim "o que é configurado no check-in é o que aparece".
    const effTarget = (auto: boolean, override: unknown, map: StdMap): number => {
      const snap = Number(map[date] ?? 0);
      if (snap > 0) return snap;
      return auto ? lastTargetOf(map) : Number(override ?? 0);
    };
    // Mapeamento legado de colunas: Atividades↔revenue, Reuniões↔meetings,
    // Leads Validados↔orders. Só entram as métricas configuradas (>0).
    // startDate: dia em que a meta passou a valer (created_at, data local). Antes
    // disso a meta é 0 no histórico — não se aplica retroativamente. Ausente nas
    // métricas padrão (sempre existiram).
    type MetricDef = { goalId: string; name: string; target: number; perDay: StdMap; perDayTarget: StdMap; subgoals?: MetricDef[]; startDate?: ISODate };
    const localISODate = (ts?: string | null): ISODate | undefined => {
      if (!ts) return undefined;
      const d = new Date(ts);
      if (isNaN(d.getTime())) return undefined;
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` as ISODate;
    };
    const minStart = (defs: MetricDef[]): ISODate | undefined => {
      const ss = defs.map((d) => d.startDate).filter(Boolean).sort() as ISODate[];
      return ss[0];
    };
    const metricDefs: MetricDef[] = [
      { goalId: 'std:atividades', name: 'Atividades', target: effTarget(isAuto(cfg?.use_auto_calculated_revenue), cfg?.override_daily_revenue, tgt.revenue), perDay: ach.revenue, perDayTarget: tgt.revenue },
      { goalId: 'std:reunioes', name: 'Reuniões Marcadas', target: effTarget(isAuto(cfg?.use_auto_calculated_meetings), cfg?.override_daily_meetings, tgt.meetings), perDay: ach.meetings, perDayTarget: tgt.meetings },
      { goalId: 'std:leads', name: 'Leads Validados', target: effTarget(isAuto(cfg?.use_auto_calculated_orders), cfg?.override_daily_orders, tgt.orders), perDay: ach.orders, perDayTarget: tgt.orders },
    ];
    const STD_BY_METRIC: Record<string, string> = { meetings: 'std:reunioes', orders: 'std:leads', revenue: 'std:atividades' };

    // Mostra TODAS as metas ativas configuradas pelo gestor (mesmo critério do
    // check-in da pessoa) — sem filtrar por daily_target > 0, para as duas telas
    // ficarem iguais.
    const personGoals = goals.filter(
      (g) => g.user_id === pair.user_id && g.client_id === pair.client_id,
    );
    const buildCustomDef = (goal: typeof personGoals[number]): MetricDef => ({
      goalId: goal.id,
      name: goal.goal_name,
      target: Number(goal.daily_target ?? 0),
      perDay: manualByGoal.get(goal.id) ?? {},
      perDayTarget: customTargetByGoal.get(goal.id) ?? {},
      startDate: localISODate((goal as { created_at?: string | null }).created_at),
    });
    const childrenByParent = new Map<string, typeof personGoals>();
    for (const g of personGoals) {
      if (g.parent_goal_id) {
        const arr = childrenByParent.get(g.parent_goal_id) ?? [];
        arr.push(g);
        childrenByParent.set(g.parent_goal_id, arr);
      }
    }
    const sumMaps = (maps: StdMap[]): StdMap => {
      const out: StdMap = {};
      for (const m of maps) for (const [d, v] of Object.entries(m)) out[d] = (out[d] ?? 0) + (Number(v) || 0);
      return out;
    };
    for (const goal of personGoals) {
      if (goal.parent_goal_id || goal.parent_std_metric) continue; // submetas entram aninhadas no pai
      const children = childrenByParent.get(goal.id) ?? [];
      if (children.length === 0) {
        metricDefs.push(buildCustomDef(goal));
      } else {
        // Pai = soma das submetas (alvo e realizado).
        const subDefs = children.map(buildCustomDef);
        metricDefs.push({
          goalId: goal.id,
          name: goal.goal_name,
          target: subDefs.reduce((s, c) => s + c.target, 0),
          perDay: sumMaps(subDefs.map((c) => c.perDay)),
          perDayTarget: sumMaps(subDefs.map((c) => c.perDayTarget)),
          subgoals: subDefs,
          startDate: localISODate((goal as { created_at?: string | null }).created_at) ?? minStart(subDefs),
        });
      }
    }

    // Submetas com meta-mãe PADRÃO: aninha sob o std correspondente.
    for (const goal of personGoals) {
      if (!goal.parent_std_metric) continue;
      const stdId = STD_BY_METRIC[goal.parent_std_metric];
      const def = metricDefs.find((m) => m.goalId === stdId);
      if (def) (def.subgoals ??= []).push(buildCustomDef(goal));
    }
    // Std só aparece se tem meta configurada OU tem submetas.
    const stdIds = new Set(['std:atividades', 'std:reunioes', 'std:leads']);
    // Std COM submetas vira a SOMA das submetas (sobrescreve a medição), igual
    // ao pai personalizado.
    for (const def of metricDefs) {
      if (stdIds.has(def.goalId) && def.subgoals && def.subgoals.length > 0) {
        def.target = def.subgoals.reduce((s, c) => s + c.target, 0);
        def.perDay = sumMaps(def.subgoals.map((c) => c.perDay));
        def.perDayTarget = sumMaps(def.subgoals.map((c) => c.perDayTarget));
        // Std vira soma das submetas → herda o início mais antigo delas (a meta
        // padrão em si sempre existiu, mas aqui ela É a soma das custom).
        def.startDate = minStart(def.subgoals);
      }
    }
    const visibleMetricDefs = metricDefs.filter(
      (m) => !stdIds.has(m.goalId) || m.target > 0 || (m.subgoals && m.subgoals.length > 0),
    );

    const personLoggedDays = loggedDays.get(pk) ?? new Set<ISODate>();

    const toMetricVM = (m: MetricDef): SdrMetricVM => {
      const start = m.startDate;
      let weekTarget: number;
      let weekExpectedToDate: number;
      if (!start) {
        // Métrica sem data de início (padrão) — comportamento inalterado.
        weekTarget = m.target * weekDays.length;
        weekExpectedToDate = m.target * weekElapsed.length;
      } else {
        // Meta de um dia passado/hoje: 0 antes da meta existir; senão o snapshot
        // do dia, ou a meta atual quando não houve snapshot.
        const pastTarget = (d: ISODate) => (d < start ? 0 : (m.perDayTarget[d] || m.target));
        // Projeção de dias FUTUROS = média das metas dos dias já decorridos com
        // a meta ativa (hoje 10 → futuro 10; amanhã 20 → futuro média(10,20)=15).
        const elapsedWithGoal = weekElapsed.filter((d) => d >= start);
        const projFuture = elapsedWithGoal.length
          ? elapsedWithGoal.reduce((s, d) => s + pastTarget(d), 0) / elapsedWithGoal.length
          : m.target;
        weekTarget = weekDays.reduce((s, d) => s + (d <= date ? pastTarget(d) : projFuture), 0);
        weekExpectedToDate = weekElapsed.reduce((s, d) => s + pastTarget(d), 0);
      }
      return {
        goalId: m.goalId,
        name: m.name,
        dailyTarget: m.target,
        todayRealized: m.perDay[date] ?? 0,
        weekRealized: sumInRange(m.perDay, weekDays.filter((d) => d <= date)),
        weekTarget,
        weekExpectedToDate,
        perDay: m.perDay,
        perDayTarget: m.perDayTarget,
        startDate: start,
        subgoals: m.subgoals?.map(toMetricVM),
      };
    };
    const metrics: SdrMetricVM[] = visibleMetricDefs.map(toMetricVM);

    // "Bateu" usa a meta DAQUELE dia (snapshot do log); quando o snapshot vem 0
    // (não capturado no check-in, ex.: override só na config), cai na meta
    // efetiva — senão contaria como batida indevidamente. Só é batida automática
    // se a meta efetiva também for 0. Dias sem log não entram no cálculo (a
    // pessoa pode não ter trabalhado) — viram neutros no card.
    const dayHit = (d: ISODate): boolean | null => {
      if (!personLoggedDays.has(d)) return null;
      if (metrics.length === 0) return null;
      return metrics.every((m) => {
        const t = m.perDayTarget[d] || m.dailyTarget;
        if (t <= 0) return true;
        return (m.perDay[d] ?? 0) >= t * 0.9;
      });
    };
    const last3Days = last3.map((d) => ({
      date: d,
      values: metrics.map((m) => m.perDay[d] ?? 0),
      hit: dayHit(d) === true,
    }));

    const avgOfLast3PerMetric = metrics.map((m) => {
      const vals = last3.map((d) => m.perDay[d] ?? 0);
      return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    });

    const pctList = metrics
      .map((m, i) => (m.dailyTarget > 0 ? avgOfLast3PerMetric[i] / m.dailyTarget : null))
      .filter((v): v is number => v != null);
    const avgOfLast3Pct = pctList.length > 0 ? pctList.reduce((a, b) => a + b, 0) / pctList.length : null;

    // Dias seguidos sem bater, ignorando dias sem log (null) — só conta miss real.
    let consecutiveMisses = 0;
    for (let i = last3.length - 1; i >= 0; i--) {
      const h = dayHit(last3[i]);
      if (h === null) continue;
      if (h === false) consecutiveMisses++;
      else break;
    }

    // semana no ritmo / improvável: avaliadas sobre a métrica em pior situação
    const weekRealizedPct = metrics
      .filter((m) => m.weekTarget > 0)
      .map((m) => ({
        realized: m.weekRealized,
        expected: m.weekExpectedToDate,
        target: m.weekTarget,
        best: Math.max(...last3.map((d) => m.perDay[d] ?? 0), m.todayRealized, m.dailyTarget * 1.2),
      }));
    const worst = weekRealizedPct.reduce(
      (acc, m) => {
        const ratio = m.expected > 0 ? m.realized / m.expected : 1;
        return ratio < acc.ratio ? { ratio, m } : acc;
      },
      { ratio: Infinity, m: null as null | (typeof weekRealizedPct)[number] },
    );

    const status: StatusResult = sdrStatus({
      avgOfLast3Pct,
      consecutiveMisses,
      weekRealized: worst.m?.realized ?? 0,
      weekExpectedToDate: worst.m?.expected ?? 0,
      weekTarget: worst.m?.target ?? 0,
      bestDailyDelivery: worst.m?.best ?? 0,
      remainingBusinessDaysInWeek: remainingWeekDays,
    });

    entries.push({
      key: `${pair.user_id}:${pair.client_id}`,
      userId: pair.user_id,
      clientId: pair.client_id,
      clientName: client.name,
      name: profile.full_name ?? profile.email,
      email: profile.email,
      avatarUrl: profile.avatar_url,
      role,
      status,
      sdr: { metrics, last3Days, avgOfLast3PerMetric, avgOfLast3Pct, loggedDays: [...personLoggedDays] },
      impediments: personImpediments,
        tickets: personTickets,
      oneOnOneToday: oneOnOne ? { id: oneOnOne.id, statusColor: oneOnOne.status_color } : null,
      managerGuidance: managerGuidanceFor(pair.client_id, pair.user_id),
    });
  }

  // Fila: vermelhos primeiro, depois amarelos, verdes por último.
  entries.sort(
    (a, b) =>
      STATUS_ORDER[a.status.color] - STATUS_ORDER[b.status.color] ||
      a.name.localeCompare(b.name),
  );

  return {
    date,
    entries,
    holidaysByClient: Object.fromEntries(
      [...holidaysByClient.entries()].map(([k, v]) => [k, [...v]]),
    ),
  };
}

export function useDailyMeeting(
  date: ISODate,
  mode: MeetingMode,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: ['daily-meeting', date, mode],
    queryFn: () => loadDailyMeeting(date, mode),
    staleTime: 60_000,
    refetchInterval: 120_000, // dados frescos durante a reunião sem F5
    // Trocar check-in ↔ check-out mantém a tela atual enquanto o outro modo
    // carrega (sem tela em branco no meio da reunião).
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
  });
}
