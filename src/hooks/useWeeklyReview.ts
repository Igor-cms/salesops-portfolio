// Dados do Check-out Semanal.
//
// A semana "fecha sozinha": tudo aqui é derivado das datas dos realizados que
// já existem (won_date dos deals, atividades, meetings) — nenhum snapshot,
// nenhuma coluna manual. A pergunta que o módulo responde: "vamos bater o
// mês?" e, se não, "o que muda na próxima semana?".

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  businessDaysBetween,
  monthRangeOf,
  toISODate,
  type ISODate,
} from '@/lib/businessDays';
import {
  DEFAULT_THRESHOLDS,
  expectedAccumulated,
  lastClosedFriday,
  projectMonthClose,
  weeklySemaphore,
  weeklySlices,
  weeksOfMonth,
  type MonthWeek,
  type ProjectionResult,
  type SemaphoreThresholds,
  type WeekSlice,
} from '@/lib/weeklyReview';
import type { StatusColor } from '@/lib/dailyMeetingStatus';
import { classifyGoal, type GoalDef } from '@/hooks/useDailyMeeting';
import { parseJsonField } from '@/lib/parseJsonField';
import { getClientCycleIso, hasAnyClientCycle } from '@/lib/clientCycle';

// ---------------------------------------------------------------------------
// View models
// ---------------------------------------------------------------------------

export interface FunnelVM {
  pipelineId: string;
  name: string;
  monthTarget: number;
  realized: number;
  expected: number;
  gap: number; // esperado - realizado (positivo = atrás)
  projection: ProjectionResult;
  color: StatusColor;
  trend: WeekSlice[]; // semanas fechadas (W1, W2, ...)
  prevMonthRealized: number;
}

export interface SdrRevenueShare {
  sdrUserId: string | null; // null = origem não rastreada
  sdrName: string;
  revenue: number;
  dealsCount: number;
}

export interface PlanItemVM {
  id: string;
  description: string;
  estimatedValue: number;
  pipelineId: string | null;
  helpNeeded: string | null;
}

export interface AccountVM {
  clientId: string;
  clientName: string;
  currency: string;
  monthTarget: number;
  realized: number;
  expected: number;
  projection: ProjectionResult;
  color: StatusColor;
  criticalFunnel: { name: string; gap: number } | null;
  funnels: FunnelVM[];
  newClientsBySdr: SdrRevenueShare[];
  planItems: PlanItemVM[];
  planTotal: number;
  gapToExpected: number;
  needsPlan: boolean; // amarelo/vermelho
  hasPlan: boolean;
}

export interface SdrMetricWeekly {
  goalId: string;
  name: string;
  kind: string;
  weekRealized: number;
  weekTarget: number;
  monthRealized: number;
  monthTarget: number;
  projection: ProjectionResult;
  // Métricas padrão: realizado por DADOS REAIS (atividades/reuniões/deals), só
  // para comparar com o auto-reportado (weekRealized/monthRealized vêm do
  // check-out). undefined nas metas custom.
  weekRealizedReal?: number;
  monthRealizedReal?: number;
  // Submetas aninhadas: quando presentes, esta métrica é uma meta PRIMÁRIA
  // (Reuniões Marcadas / Atividades / Leads Validados ou meta custom pai) e
  // renderiza os filhos dentro do próprio card, como na Reunião Diária.
  subgoals?: SdrMetricWeekly[];
}

export interface GoalChangeVM {
  field: string;
  oldValue: number | null;
  newValue: number | null;
  reason: string | null;
  changedAt: string;
  changedByName: string | null;
}

export interface SdrWeekRow {
  week: MonthWeek;
  values: { realized: number; target: number }[]; // na ordem de metrics
  color: StatusColor;
  goalChanges: GoalChangeVM[];
}

export interface NoteVM {
  id: string;
  category: string | null;
  description: string;
  isImpediment: boolean;
  ownerName: string | null;
  dueDate: string | null;
  weekEndDate: string;
}

export interface SdrVM {
  userId: string;
  clientId: string;
  name: string;
  clientName: string;
  currency: string;
  metrics: SdrMetricWeekly[];
  weekColor: StatusColor;
  weekReason: string;
  weeks: SdrWeekRow[];
  conversions: {
    activitiesToMeetings: number | null; // reuniões marcadas / atividades
    meetingsHeldRate: number | null; // realizadas / (realizadas + no-show)
    heldToDeals: number | null; // negócios originados / reuniões realizadas
  };
  // Rastro reunião → receita, separado por papel: como quem MARCOU a reunião
  // (SDR, scheduled_by) e como quem a FEZ (AE, performer). Sem misturar.
  origin: {
    asScheduler: OriginStats; // reuniões que ESTE usuário marcou
    asPerformer: OriginStats; // reuniões que ESTE usuário conduziu
  };
  notes: NoteVM[];
}

export interface OriginStats {
  pipelineGenerated: number; // valor de negócios abertos originados das reuniões
  revenueClosed: number; // receita won no ciclo originada das reuniões
  dealsCount: number; // negócios ganhos no ciclo
  avgTicket: number;
  avgCycleDays: number | null; // reunião -> fechamento
}

// AE no check-out semanal: receita realizada/meta da semana fechada e do mês,
// com projeção — o agregado do que o AE fez (espelha o AeVM da Reunião Diária).
export interface AeWeeklyVM {
  userId: string;
  clientId: string;
  name: string;
  clientName: string;
  currency: string;
  weekRealized: number;
  weekTarget: number;
  monthRealized: number;
  monthTarget: number;
  projection: ProjectionResult;
  weekColor: StatusColor;
}

export interface CommitmentVM {
  id: string;
  description: string;
  ownerName: string;
  dueDate: string | null;
  status: 'open' | 'done' | 'dropped';
  weekEndDate: string;
  ageWeeks: number;
  linkLabel: string | null; // conta, funil ou SDR
  source: 'weekly' | '1on1';
}

export interface WeeklyReviewData {
  reviewWeekEnd: ISODate; // sexta da semana fechada
  weekIndex: number;
  monthLabel: string;
  remainingBusinessDays: number; // da conta com calendário padrão (sem feriado por conta? usa max)
  accounts: AccountVM[];
  sdrs: SdrVM[];
  aes: AeWeeklyVM[];
  prevCommitments: CommitmentVM[];
  thresholds: SemaphoreThresholds;
  weeks: MonthWeek[];
  pendingPlans: string[]; // nomes de contas/SDRs em atenção sem plano
}

// ---------------------------------------------------------------------------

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

function sumDays(perDay: Record<ISODate, number>, days: ISODate[]): number {
  return days.reduce((acc, d) => acc + (perDay[d] ?? 0), 0);
}

function dailyColor(ratio: number): StatusColor {
  if (ratio >= 0.9) return 'green';
  if (ratio >= 0.7) return 'yellow';
  return 'red';
}

const NEW_CLIENT_RE = /new\s*client/i;

async function loadWeeklyReview(today: ISODate): Promise<WeeklyReviewData> {
  const reviewWeekEnd = lastClosedFriday(today);
  const month = monthRangeOf(reviewWeekEnd);
  // Período por cliente: respeita o ciclo fiscal (ex.: Harbor 21→20). Sem ciclo =
  // mês de calendário. Os FETCHES usam uma janela estendida (margem) para cobrir
  // o ciclo deslocado de qualquer cliente; cada loop refiltra pelo ciclo do seu
  // cliente via monthOf().
  const monthOf = (clientId: string) => getClientCycleIso(clientId, reviewWeekEnd);
  const marginMs = 35 * 86400000;
  const fetchStart = hasAnyClientCycle ? toISODate(new Date(new Date(`${month.start}T00:00:00`).getTime() - marginMs)) : month.start;
  const fetchEnd = hasAnyClientCycle ? toISODate(new Date(new Date(`${month.end}T00:00:00`).getTime() + marginMs)) : month.end;
  const [yearNum, monthNum] = [Number(reviewWeekEnd.slice(0, 4)), Number(reviewWeekEnd.slice(5, 7))];
  const prevMonthRef = toISODate(new Date(yearNum, monthNum - 2, 15));
  const prevMonth = monthRangeOf(prevMonthRef);
  const [prevYearNum, prevMonthNum] = [
    Number(prevMonth.start.slice(0, 4)),
    Number(prevMonth.start.slice(5, 7)),
  ];
  // Mês seguinte — p/ buscar metas do ciclo fiscal que fecha no próximo mês
  // (ex.: Harbor 21→20). O mês de meta de cada cliente é o de FECHAMENTO do ciclo.
  const nextMonthNum = monthNum === 12 ? 1 : monthNum + 1;
  const nextYearNum = monthNum === 12 ? yearNum + 1 : yearNum;
  const cycleEndMY = (clientId: string) => {
    const end = monthOf(clientId).end; // yyyy-MM-dd
    return { month: Number(end.slice(5, 7)), year: Number(end.slice(0, 4)) };
  };
  const targetsForClient = (clientId: string, all: Array<{ client_id: string; pipeline_pipedrive_id: string; revenue_target: number | null; month?: number; year?: number }>) => {
    const { month, year } = cycleEndMY(clientId);
    return all.filter((t) => t.client_id === clientId && Number(t.month) === month && Number(t.year) === year);
  };

  // --- thresholds configuráveis --------------------------------------------
  const { data: settingsRow } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'weekly_semaphore')
    .maybeSingle();
  const thresholds: SemaphoreThresholds = {
    ...DEFAULT_THRESHOLDS,
    ...((settingsRow?.value as Partial<SemaphoreThresholds>) ?? {}),
  };

  // --- contas ativas com meta ----------------------------------------------
  const [{ data: clients }, { data: holidayRows }] = await Promise.all([
    supabase.from('clients').select('id, name, currency').eq('is_active', true),
    supabase
      .from('company_holidays')
      .select('client_id, holiday_date')
      .gte('holiday_date', prevMonth.start)
      .lte('holiday_date', fetchEnd),
  ]);
  const clientIds = (clients ?? []).map((c) => c.id);
  const holidaysByClient = new Map<string, Set<ISODate>>();
  for (const h of holidayRows ?? []) {
    if (!holidaysByClient.has(h.client_id)) holidaysByClient.set(h.client_id, new Set());
    holidaysByClient.get(h.client_id)!.add(h.holiday_date);
  }

  const [
    targets,
    prevTargets,
    pipelines,
    deals,
    prevDeals,
    sdrSettings,
    profilesRes,
    goals,
    activities,
    outreachStages,
    meetingsRows,
    logs,
    planItems,
    notes,
    categories,
    commitments,
    oneOnOnes,
    goalChanges,
    allocations,
  ] = await Promise.all([
    supabase
      .from('pipeline_monthly_targets')
      .select('client_id, pipeline_pipedrive_id, revenue_target, month, year')
      .in('client_id', clientIds)
      .in('month', [monthNum, nextMonthNum])
      .in('year', [yearNum, nextYearNum])
      .then((r) => r.data ?? []),
    supabase
      .from('pipeline_monthly_targets')
      .select('client_id, pipeline_pipedrive_id, revenue_target')
      .in('client_id', clientIds)
      .eq('month', prevMonthNum)
      .eq('year', prevYearNum)
      .then((r) => r.data ?? []),
    supabase
      .from('pipedrive_pipelines')
      .select('client_id, pipedrive_id, name')
      .in('client_id', clientIds)
      .then((r) => r.data ?? []),
    fetchAll<{
      client_id: string;
      pipedrive_id: string;
      amount: number | null;
      won_date: string | null;
      pipeline_id: string | null;
      origin_meeting_id: string | null;
      person_pipedrive_id: string | null;
      status: string;
      title: string | null;
    }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        // won no período (receita fechada) + abertos (pipeline gerado). A
        // atribuição à reunião é resolvida por uma cadeia de fallback
        // (deal direto → atividade → e-mail/pessoa), por isso traz
        // pipedrive_id e person_pipedrive_id.
        .select('client_id, pipedrive_id, amount, won_date, pipeline_id, origin_meeting_id, person_pipedrive_id, status, title')
        .in('client_id', clientIds)
        .or(`and(status.eq.won,won_date.gte.${fetchStart},won_date.lte.${fetchEnd}),status.eq.open`)
        .range(f, t),
    ),
    fetchAll<{ client_id: string; amount: number | null; won_date: string | null; pipeline_id: string | null }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('client_id, amount, won_date, pipeline_id')
        .in('client_id', clientIds)
        .eq('status', 'won')
        .gte('won_date', prevMonth.start)
        .lte('won_date', prevMonth.end)
        .range(f, t),
    ),
    supabase
      .from('daily_checkin_settings')
      .select('user_id, client_id, sales_function, override_daily_meetings, override_daily_orders, override_daily_revenue, use_auto_calculated_meetings, use_auto_calculated_orders, use_auto_calculated_revenue')
      // boolean no banco, mas o types.ts o tipa como string (ver useDailyMeeting)
      .eq('checkin_enabled', true as unknown as string)
      .then((r) => r.data ?? []),
    supabase.from('profiles').select('id, full_name, email, sales_function, is_active'),
    fetchAll<GoalDef>((f, t) =>
      supabase
        .from('daily_checkin_goals')
        .select('id, user_id, client_id, goal_name, daily_target, monthly_target, is_pipedrive_linked, pipedrive_metric_type, parent_goal_id, parent_std_metric')
        .eq('is_active', true)
        .is('deleted_at', null)
        .in('client_id', clientIds)
        .order('sort_order')
        .range(f, t),
    ),
    fetchAll<{ client_id: string; due_date: string | null }>((f, t) =>
      supabase
        .from('pipedrive_activities')
        .select('client_id, due_date')
        .in('client_id', clientIds)
        .eq('done', true)
        .gte('due_date', fetchStart)
        .lte('due_date', reviewWeekEnd)
        .range(f, t),
    ),
    supabase
      .from('pipedrive_stages')
      .select('client_id, pipedrive_id')
      .in('client_id', clientIds)
      .ilike('name', '%initial outreach%')
      .then((r) => r.data ?? []),
    fetchAll<{
      id: string;
      client_id: string;
      performer_user_id: string | null;
      scheduled_by_user_id: string | null;
      created_at: string;
      scheduled_at: string;
      status: string;
      pipedrive_deal_id: string | null;
      pipedrive_activity_id: string | null;
      guest_email: string | null;
    }>((f, t) =>
      supabase
        .from('meetings')
        .select('id, client_id, performer_user_id, scheduled_by_user_id, created_at, scheduled_at, status, pipedrive_deal_id, pipedrive_activity_id, guest_email')
        .in('client_id', clientIds)
        .gte('created_at', `${fetchStart}T00:00:00`)
        .range(f, t),
    ),
    fetchAll<{
      user_id: string; client_id: string; log_date: string; checkout_custom_goals_achieved: unknown;
      daily_meetings_target: number | null; daily_orders_target: number | null; daily_revenue_target: number | null;
      checkout_meetings_achieved: number | null; checkout_orders_achieved: number | null; checkout_revenue_achieved: number | null;
    }>((f, t) =>
      supabase
        .from('daily_checkin_logs')
        .select('user_id, client_id, log_date, checkout_custom_goals_achieved, daily_meetings_target, daily_orders_target, daily_revenue_target, checkout_meetings_achieved, checkout_orders_achieved, checkout_revenue_achieved')
        .in('client_id', clientIds)
        .gte('log_date', fetchStart)
        .lte('log_date', reviewWeekEnd)
        .range(f, t),
    ),
    supabase
      .from('recovery_plan_items')
      .select('id, client_id, sdr_user_id, description, estimated_value, pipeline_id, help_needed')
      .eq('week_end_date', reviewWeekEnd)
      .then((r) => r.data ?? []),
    supabase
      .from('structured_notes')
      .select('id, user_id, client_id, category_id, description, is_impediment, owner_name, due_date, week_end_date')
      .gte('week_end_date', fetchStart)
      .lte('week_end_date', reviewWeekEnd)
      .then((r) => r.data ?? []),
    supabase.from('note_categories').select('id, name').then((r) => r.data ?? []),
    supabase
      .from('weekly_commitments')
      .select('id, description, owner_name, due_date, status, week_end_date, client_id, sdr_user_id, pipeline_id')
      .lt('week_end_date', reviewWeekEnd)
      .or(`status.eq.open,week_end_date.gte.${toISODate(new Date(new Date(reviewWeekEnd).getTime() - 8 * 86400000))}`)
      .order('week_end_date')
      .then((r) => r.data ?? []),
    supabase
      .from('one_on_one_requests')
      .select('id, user_id, client_id, reason, request_date, status')
      .eq('status', 'open')
      .then((r) => r.data ?? []),
    supabase
      .from('goal_change_log')
      .select('goal_id, client_id, user_id, field, old_value, new_value, reason, changed_by, changed_at')
      .gte('changed_at', `${fetchStart}T00:00:00`)
      .then((r) => r.data ?? []),
    // Alocação de receita por (AE, conta) no mês — identifica AEs e a meta deles.
    supabase
      .from('user_goal_allocations')
      .select('user_id, client_id, revenue_allocation, monthly_planning!inner(month, year)')
      .in('monthly_planning.month', [monthNum, nextMonthNum])
      .in('monthly_planning.year', [yearNum, nextYearNum])
      .then((r) => r.data ?? []),
  ]);

  const profiles = profilesRes.data ?? [];
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const pipelineName = new Map<string, string>();
  for (const p of pipelines) pipelineName.set(`${p.client_id}:${p.pipedrive_id}`, p.name);
  const categoryById = new Map(categories.map((c) => [c.id, c.name]));
  const clientById = new Map((clients ?? []).map((c) => [c.id, c.name]));
  const clientCurrency = new Map(
    (clients ?? []).map((c) => [c.id, (c as { currency?: string | null }).currency ?? 'BRL']),
  );
  // override de função por (cliente, usuário) — ex.: Jordan é AE só na Cedar.
  const roleByPair = new Map(
    (sdrSettings as { user_id: string; client_id: string; sales_function: string | null }[]).map(
      (s) => [`${s.client_id}:${s.user_id}`, s.sales_function],
    ),
  );

  // --- prospecções (mesma definição do check-out diário) --------------------
  const outreachByClient = new Map<string, string[]>();
  for (const s of outreachStages) {
    if (!outreachByClient.has(s.client_id)) outreachByClient.set(s.client_id, []);
    outreachByClient.get(s.client_id)!.push(s.pipedrive_id);
  }
  const prospectionPerDay = new Map<string, Record<ISODate, number>>();
  for (const [clientId, stageIds] of outreachByClient) {
    const rows = await fetchAll<{ pipedrive_stage_change_time: string | null; pipedrive_add_time: string | null }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('pipedrive_stage_change_time, pipedrive_add_time')
        .eq('client_id', clientId)
        .in('stage_id', stageIds)
        .range(f, t),
    );
    const rec: Record<ISODate, number> = {};
    for (const d of rows) {
      const ts = d.pipedrive_stage_change_time ?? d.pipedrive_add_time;
      if (!ts) continue;
      const day = toISODate(new Date(ts));
      rec[day] = (rec[day] ?? 0) + 1;
    }
    prospectionPerDay.set(clientId, rec);
  }

  // --- índices por dia -------------------------------------------------------
  const activityPerDay = new Map<string, Record<ISODate, number>>();
  for (const a of activities) {
    if (!a.due_date) continue;
    const rec = activityPerDay.get(a.client_id) ?? {};
    rec[a.due_date] = (rec[a.due_date] ?? 0) + 1;
    activityPerDay.set(a.client_id, rec);
  }
  const meetingPerDay = new Map<string, Record<ISODate, number>>(); // client:user
  const meetingById = new Map<
    string,
    Pick<(typeof meetingsRows)[number], 'id' | 'performer_user_id' | 'scheduled_by_user_id'>
  >();
  for (const m of meetingsRows) {
    meetingById.set(m.id, m);
    const sdr = m.performer_user_id ?? m.scheduled_by_user_id;
    if (!sdr) continue;
    const key = `${m.client_id}:${sdr}`;
    const day = toISODate(new Date(m.created_at));
    const rec = meetingPerDay.get(key) ?? {};
    rec[day] = (rec[day] ?? 0) + 1;
    meetingPerDay.set(key, rec);
  }
  const manualByGoal = new Map<string, Record<ISODate, number>>();
  type StdMap = { meetings: Record<ISODate, number>; orders: Record<ISODate, number>; revenue: Record<ISODate, number> };
  const emptyStd = (): StdMap => ({ meetings: {}, orders: {}, revenue: {} });
  // Target padrão por dia (snapshot) — só para o modo auto-cálculo, igual à diária.
  const stdTargetByPair = new Map<string, StdMap>();
  // Realizado padrão AUTO-REPORTADO no check-out (fonte de verdade do time, igual
  // à Reunião Diária). Os dados reais (atividades/reuniões/prospecções) ficam para
  // comparação (delta) na tela de detalhe.
  const stdAchievedByPair = new Map<string, StdMap>();
  for (const log of logs) {
    // JSONB chega como string via PostgREST — parseJsonField cobre os dois casos.
    const achieved = parseJsonField<{ id?: string; achieved?: number }>(log.checkout_custom_goals_achieved);
    for (const g of achieved) {
      if (!g?.id) continue;
      const rec = manualByGoal.get(g.id) ?? {};
      rec[log.log_date] = Number(g.achieved ?? 0);
      manualByGoal.set(g.id, rec);
    }
    const pk = `${log.client_id}:${log.user_id}`;
    const st = stdTargetByPair.get(pk) ?? emptyStd();
    st.meetings[log.log_date] = Number(log.daily_meetings_target ?? 0);
    st.orders[log.log_date] = Number(log.daily_orders_target ?? 0);
    st.revenue[log.log_date] = Number(log.daily_revenue_target ?? 0);
    stdTargetByPair.set(pk, st);
    const sa = stdAchievedByPair.get(pk) ?? emptyStd();
    sa.meetings[log.log_date] = Number(log.checkout_meetings_achieved ?? 0);
    sa.orders[log.log_date] = Number(log.checkout_orders_achieved ?? 0);
    sa.revenue[log.log_date] = Number(log.checkout_revenue_achieved ?? 0);
    stdAchievedByPair.set(pk, sa);
  }
  // Config do gestor por par (override manual ou auto-cálculo das 3 padrão).
  const settingsByPair = new Map(
    (sdrSettings as Array<{
      user_id: string; client_id: string;
      override_daily_meetings: unknown; override_daily_orders: unknown; override_daily_revenue: unknown;
      use_auto_calculated_meetings: unknown; use_auto_calculated_orders: unknown; use_auto_calculated_revenue: unknown;
    }>).map((s) => [`${s.client_id}:${s.user_id}`, s]),
  );
  const isAuto = (v: unknown) => v === true || v === 'true';
  const lastTargetOf = (map: Record<ISODate, number>): number => {
    const days = Object.keys(map).filter((d) => (map[d] ?? 0) > 0).sort();
    return days.length ? map[days[days.length - 1]] : 0;
  };
  // Meta diária efetiva da métrica padrão: override manual (0/null = não exibe) ou,
  // no auto-cálculo, o último target gravado no log. Igual ao effTarget da diária.
  const effDailyTarget = (auto: boolean, override: unknown, map: Record<ISODate, number>): number =>
    auto ? lastTargetOf(map) : Number(override ?? 0);

  // Alocação de receita por (conta, AE) — identifica AEs e a meta deles.
  // Alocação por (conta, AE, mês) — pra pegar a do mês de fechamento do ciclo.
  const revenueAllocByMonth = new Map<string, number>();
  for (const a of (allocations as Array<{ user_id: string; client_id: string; revenue_allocation: number | null; monthly_planning?: { month?: number; year?: number } }>)) {
    const mp = a.monthly_planning;
    revenueAllocByMonth.set(`${a.client_id}:${a.user_id}:${Number(mp?.month)}:${Number(mp?.year)}`, Number(a.revenue_allocation ?? 0));
  }
  const allocOf = (clientId: string, userId: string) => {
    const { month, year } = cycleEndMY(clientId);
    return revenueAllocByMonth.get(`${clientId}:${userId}:${month}:${year}`) ?? 0;
  };
  // Receita won por dia por conta (escopo: pipelines com meta) — base do realizado
  // dos AEs por semana/mês.
  const targetPipelineByClient = new Map<string, Set<string>>();
  for (const t of targets) {
    if (!targetPipelineByClient.has(t.client_id)) targetPipelineByClient.set(t.client_id, new Set());
    targetPipelineByClient.get(t.client_id)!.add(t.pipeline_pipedrive_id);
  }
  const clientRevenuePerDay = new Map<string, Record<ISODate, number>>();
  for (const d of deals) {
    if (d.status !== 'won' || !d.won_date) continue;
    const pipes = targetPipelineByClient.get(d.client_id);
    if (pipes && d.pipeline_id && !pipes.has(d.pipeline_id)) continue;
    const rec = clientRevenuePerDay.get(d.client_id) ?? {};
    rec[d.won_date] = (rec[d.won_date] ?? 0) + Number(d.amount ?? 0);
    clientRevenuePerDay.set(d.client_id, rec);
  }
  const accountMonthTargetByClient = new Map<string, number>();
  for (const client of (clients ?? [])) {
    accountMonthTargetByClient.set(
      client.id,
      targetsForClient(client.id, targets).reduce((a, t) => a + Number(t.revenue_target ?? 0), 0),
    );
  }

  // reuniões de origem dos deals (podem ser anteriores ao mês)
  const originIds = [...new Set(deals.map((d) => d.origin_meeting_id).filter(Boolean))] as string[];
  const missingOrigin = originIds.filter((id) => !meetingById.has(id));
  if (missingOrigin.length > 0) {
    const { data: extra } = await supabase
      .from('meetings')
      .select('id, client_id, performer_user_id, scheduled_by_user_id, created_at, scheduled_at, status')
      .in('id', missingOrigin);
    for (const m of extra ?? []) meetingById.set(m.id, m);
  }

  // --- contas -----------------------------------------------------------------
  // Contas com gente no check-in aparecem mesmo SEM meta cadastrada (card com
  // meta 0 e a receita ganha real); antes sumiam por falta de pipeline_monthly_targets.
  const clientsWithPeople = new Set((sdrSettings as Array<{ client_id: string }>).map((s) => s.client_id));
  const accounts: AccountVM[] = [];
  for (const client of clients ?? []) {
    const clientTargets = targetsForClient(client.id, targets);
    if (clientTargets.length === 0 && !clientsWithPeople.has(client.id)) continue;

    const holidaySet = holidaysByClient.get(client.id) ?? new Set<ISODate>();
    const cMonth = monthOf(client.id);
    const monthDays = businessDaysBetween(cMonth.start, cMonth.end, holidaySet);
    const closedDays = monthDays.filter((d) => d <= reviewWeekEnd);
    const remainingDays = monthDays.length - closedDays.length;
    const weeks = weeksOfMonth(cMonth.start, cMonth.end, reviewWeekEnd);

    const won = deals.filter((d) => d.client_id === client.id && d.status === 'won' && d.won_date);
    const targetPipelineIds = new Set(clientTargets.map((t) => t.pipeline_pipedrive_id));
    // Sem meta cadastrada: considera toda a receita ganha (não há funil p/ escopar).
    const scoped = targetPipelineIds.size === 0
      ? won
      : won.filter((w) => !w.pipeline_id || targetPipelineIds.has(w.pipeline_id));

    const revenuePerDay: Record<ISODate, number> = {};
    for (const w of scoped) {
      revenuePerDay[w.won_date!] = (revenuePerDay[w.won_date!] ?? 0) + Number(w.amount ?? 0);
    }

    const monthTarget = clientTargets.reduce((acc, t) => acc + Number(t.revenue_target ?? 0), 0);
    const realized = sumDays(revenuePerDay, closedDays);
    const expected = expectedAccumulated(monthTarget, closedDays.length, monthDays.length);
    const projection = projectMonthClose(monthTarget, realized, revenuePerDay, closedDays, remainingDays, thresholds);
    const color = weeklySemaphore(projection, thresholds);

    const funnels: FunnelVM[] = clientTargets.map((t) => {
      const fTarget = Number(t.revenue_target ?? 0);
      const fDeals = won.filter((w) => w.pipeline_id === t.pipeline_pipedrive_id);
      const fPerDay: Record<ISODate, number> = {};
      for (const w of fDeals) fPerDay[w.won_date!] = (fPerDay[w.won_date!] ?? 0) + Number(w.amount ?? 0);
      const fRealized = sumDays(fPerDay, closedDays);
      const fExpected = expectedAccumulated(fTarget, closedDays.length, monthDays.length);
      const fProjection = projectMonthClose(fTarget, fRealized, fPerDay, closedDays, remainingDays, thresholds);
      const prevRealized = prevDeals
        .filter((w) => w.client_id === client.id && w.pipeline_id === t.pipeline_pipedrive_id)
        .reduce((acc, w) => acc + Number(w.amount ?? 0), 0);
      return {
        pipelineId: t.pipeline_pipedrive_id,
        name: pipelineName.get(`${client.id}:${t.pipeline_pipedrive_id}`) ?? t.pipeline_pipedrive_id,
        monthTarget: fTarget,
        realized: fRealized,
        expected: fExpected,
        gap: fExpected - fRealized,
        projection: fProjection,
        color: weeklySemaphore(fProjection, thresholds),
        trend: weeklySlices(fPerDay, weeks, fTarget, monthDays.length, holidaySet),
        prevMonthRealized: prevRealized,
      };
    });

    const critical = funnels.reduce(
      (worst, f) => (f.gap > (worst?.gap ?? 0) ? f : worst),
      null as FunnelVM | null,
    );

    // New Clients por SDR de origem
    const ncPipelines = clientTargets
      .map((t) => t.pipeline_pipedrive_id)
      .filter((pid) => NEW_CLIENT_RE.test(pipelineName.get(`${client.id}:${pid}`) ?? ''));
    const ncDeals = won.filter((w) => w.pipeline_id && ncPipelines.includes(w.pipeline_id));
    const bySdr = new Map<string | null, { revenue: number; count: number }>();
    for (const d of ncDeals) {
      const meeting = d.origin_meeting_id ? meetingById.get(d.origin_meeting_id) : null;
      const sdr = meeting ? (meeting.performer_user_id ?? meeting.scheduled_by_user_id) : null;
      const cur = bySdr.get(sdr) ?? { revenue: 0, count: 0 };
      cur.revenue += Number(d.amount ?? 0);
      cur.count += 1;
      bySdr.set(sdr, cur);
    }
    const newClientsBySdr: SdrRevenueShare[] = [...bySdr.entries()]
      .map(([sdrUserId, v]) => ({
        sdrUserId,
        sdrName: sdrUserId
          ? (profileById.get(sdrUserId)?.full_name ?? profileById.get(sdrUserId)?.email ?? 'SDR')
          : 'Origem não rastreada',
        revenue: v.revenue,
        dealsCount: v.count,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const accountPlan = planItems.filter((p) => p.client_id === client.id && !p.sdr_user_id);
    const planVMs: PlanItemVM[] = accountPlan.map((p) => ({
      id: p.id,
      description: p.description,
      estimatedValue: Number(p.estimated_value ?? 0),
      pipelineId: p.pipeline_id,
      helpNeeded: p.help_needed,
    }));
    const planTotal = planVMs.reduce((acc, p) => acc + p.estimatedValue, 0);
    const needsPlan = color !== 'green';

    accounts.push({
      clientId: client.id,
      clientName: client.name,
      currency: clientCurrency.get(client.id) ?? 'BRL',
      monthTarget,
      realized,
      expected,
      projection,
      color,
      criticalFunnel: critical && critical.gap > 0 ? { name: critical.name, gap: critical.gap } : null,
      funnels,
      newClientsBySdr,
      planItems: planVMs,
      planTotal,
      gapToExpected: Math.max(0, expected - realized),
      needsPlan,
      hasPlan: planVMs.length > 0,
    });
  }
  accounts.sort((a, b) => (a.color === b.color ? b.gapToExpected - a.gapToExpected : a.color === 'red' ? -1 : b.color === 'red' ? 1 : a.color === 'yellow' ? -1 : 1));

  // --- Resolver reunião → negócio ---------------------------------------------
  // A receita de uma reunião raramente está no campo direto meetings.pipedrive_deal_id
  // (só é gravado em link manual/booking). Resolvemos por uma cadeia de fallback,
  // do mais direto ao inferido:
  //   1) meetings.pipedrive_deal_id          (vínculo direto, quando existe)
  //   2) meetings.pipedrive_activity_id      → pipedrive_activities.deal_pipedrive_id
  //      (o deal a que a atividade/reunião ficou registrada no Pipedrive)
  //   3) meetings.guest_email                → pipedrive_persons → deals da pessoa
  //      (com quem foi a reunião / e-mail enviado nela → negócio dessa pessoa)
  const chunk = <T,>(arr: T[], size: number): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  };

  const activityIds = [
    ...new Set(meetingsRows.map((m) => m.pipedrive_activity_id).filter(Boolean) as string[]),
  ];
  const guestEmails = [
    ...new Set(
      meetingsRows
        .map((m) => m.guest_email?.trim().toLowerCase())
        .filter((e): e is string => !!e),
    ),
  ];

  const meetingActivities = (
    await Promise.all(
      chunk(activityIds, 200).map((ids) =>
        supabase
          .from('pipedrive_activities')
          .select('client_id, pipedrive_id, deal_pipedrive_id')
          .in('client_id', clientIds)
          .in('pipedrive_id', ids)
          .then((r) => r.data ?? []),
      ),
    )
  ).flat();

  const guestPersons = (
    await Promise.all(
      chunk(guestEmails, 200).map((emails) =>
        supabase
          .from('pipedrive_persons')
          .select('client_id, pipedrive_id, primary_email')
          .in('client_id', clientIds)
          .in('primary_email', emails)
          .then((r) => r.data ?? []),
      ),
    )
  ).flat();

  // pipedrive_activity_id → deal (chave por cliente)
  const activityToDeal = new Map<string, string>();
  for (const a of meetingActivities) {
    if (a.deal_pipedrive_id) activityToDeal.set(`${a.client_id}:${a.pipedrive_id}`, a.deal_pipedrive_id);
  }
  // e-mail (lower) → person ids (chave por cliente)
  const emailToPersons = new Map<string, Set<string>>();
  for (const p of guestPersons) {
    const email = p.primary_email?.trim().toLowerCase();
    if (!email) continue;
    const key = `${p.client_id}:${email}`;
    if (!emailToPersons.has(key)) emailToPersons.set(key, new Set());
    emailToPersons.get(key)!.add(p.pipedrive_id);
  }
  // person id → deal ids (chave por cliente), restrito aos deals já carregados
  const dealsByPerson = new Map<string, string[]>();
  for (const d of deals) {
    if (!d.person_pipedrive_id || !d.pipedrive_id) continue;
    const key = `${d.client_id}:${d.person_pipedrive_id}`;
    if (!dealsByPerson.has(key)) dealsByPerson.set(key, []);
    dealsByPerson.get(key)!.push(d.pipedrive_id);
  }

  // Deal ids resolvidos por reunião (id da reunião → pipedrive_ids de deals).
  // Cada reunião usa só o primeiro elo que casar, para não dupla-contar.
  const dealIdsByMeeting = new Map<string, string[]>();
  for (const m of meetingsRows) {
    let ids: string[] = [];
    if (m.pipedrive_deal_id) {
      ids = [m.pipedrive_deal_id];
    } else if (m.pipedrive_activity_id) {
      const dealId = activityToDeal.get(`${m.client_id}:${m.pipedrive_activity_id}`);
      if (dealId) ids = [dealId];
    }
    if (ids.length === 0 && m.guest_email) {
      const persons = emailToPersons.get(`${m.client_id}:${m.guest_email.trim().toLowerCase()}`);
      if (persons) {
        const viaEmail = new Set<string>();
        for (const pid of persons) {
          for (const dealId of dealsByPerson.get(`${m.client_id}:${pid}`) ?? []) viaEmail.add(dealId);
        }
        ids = [...viaEmail];
      }
    }
    if (ids.length) dealIdsByMeeting.set(m.id, ids);
  }

  // Estatísticas de origem para um conjunto de reuniões (já atribuídas ao papel).
  // cycleStart/cycleEnd delimitam a receita FECHADA (won) reconhecida no ciclo.
  const buildOrigin = (mtgs: typeof meetingsRows, cycleStart: ISODate, cycleEnd: ISODate): OriginStats => {
    const dealToMeeting = new Map<string, (typeof meetingsRows)[number]>();
    const dealIdSet = new Set<string>();
    for (const m of mtgs) {
      for (const id of dealIdsByMeeting.get(m.id) ?? []) {
        dealIdSet.add(id);
        const prev = dealToMeeting.get(id);
        if (!prev || new Date(m.scheduled_at) < new Date(prev.scheduled_at)) dealToMeeting.set(id, m);
      }
    }
    const originDeals = deals.filter((d) => d.pipedrive_id && dealIdSet.has(d.pipedrive_id));
    const originWon = originDeals.filter(
      (d) => d.status === 'won' && d.won_date && d.won_date >= cycleStart && d.won_date <= cycleEnd,
    );
    const revenueClosed = originWon.reduce((acc, d) => acc + Number(d.amount ?? 0), 0);
    const pipelineGenerated = originDeals
      .filter((d) => d.status === 'open')
      .reduce((acc, d) => acc + Number(d.amount ?? 0), 0);
    const cycles = originWon
      .map((d) => {
        const meeting = dealToMeeting.get(d.pipedrive_id);
        if (!meeting) return null;
        return (new Date(d.won_date!).getTime() - new Date(meeting.scheduled_at).getTime()) / 86400000;
      })
      .filter((v): v is number => v != null && v >= 0);
    return {
      pipelineGenerated,
      revenueClosed,
      dealsCount: originWon.length,
      avgTicket: originWon.length > 0 ? revenueClosed / originWon.length : 0,
      avgCycleDays: cycles.length > 0 ? cycles.reduce((a, b) => a + b, 0) / cycles.length : null,
    };
  };

  // --- SDRs --------------------------------------------------------------------
  const sdrs: SdrVM[] = [];
  for (const pair of sdrSettings) {
    const profile = profileById.get(pair.user_id);
    const clientName = clientById.get(pair.client_id);
    if (!profile || !clientName) continue;
    // Só quem ainda trabalha na empresa (profiles.is_active; 'false' = desligado).
    // O profileById segue completo para resolver nomes históricos em receita/
    // compromissos — aqui só filtramos a LISTA de SDRs da reunião.
    if (String(profile.is_active) === 'false') continue;
    // papel: override por conta → função do perfil → SDR. Quem é AET naquela
    // conta (ex.: Jordan na Cedar) sai da lista de SDRs.
    const role = roleByPair.get(`${pair.client_id}:${pair.user_id}`) ?? profile.sales_function ?? 'sdr';
    if (role !== 'sdr') continue;

    const holidaySet = holidaysByClient.get(pair.client_id) ?? new Set<ISODate>();
    const cMonth = monthOf(pair.client_id);
    const monthDays = businessDaysBetween(cMonth.start, cMonth.end, holidaySet);
    const closedDays = monthDays.filter((d) => d <= reviewWeekEnd);
    const remainingDays = monthDays.length - closedDays.length;
    const weeks = weeksOfMonth(cMonth.start, cMonth.end, reviewWeekEnd);
    const closedWeeksList = weeks.filter((w) => w.closed);
    const reviewWeek = closedWeeksList[closedWeeksList.length - 1];
    // Histórico semanal inclui o ciclo/mês ANTERIOR — senão, logo após a virada
    // do ciclo (ex.: Harbor em 26/06) só apareceria 1 semana fechada.
    const histStart = getClientCycleIso(
      pair.client_id,
      toISODate(new Date(new Date(`${cMonth.start}T00:00:00`).getTime() - 86400000)),
    ).start;
    const historyWeeks = weeksOfMonth(histStart, cMonth.end, reviewWeekEnd);
    const reviewWeekDays = reviewWeek
      ? businessDaysBetween(reviewWeek.start, reviewWeek.end, holidaySet)
      : [];

    const personGoals = goals.filter(
      (g) => g.user_id === pair.user_id && g.client_id === pair.client_id && Number(g.daily_target ?? 0) > 0,
    );
    // Métricas PADRÃO (Atividades/Reuniões Marcadas/Leads Validados) — vêm do
    // settings do gestor (override/auto), igual à Reunião Diária. Realizado de
    // dados reais (atividades/reuniões/prospecções), consistente com o semanal.
    // Só entram as configuradas (meta efetiva > 0).
    const pk = `${pair.client_id}:${pair.user_id}`;
    const cfg = settingsByPair.get(pk);
    const stdTgt = stdTargetByPair.get(pk) ?? emptyStd();
    const stdAch = stdAchievedByPair.get(pk) ?? emptyStd();
    // Realizado por métrica: padrão = AUTO-REPORTADO no check-out (snapshot),
    // igual à Reunião Diária; custom linkadas = dados reais; custom manual =
    // checkout_custom_goals_achieved.
    const perDayFor = (goalId: string, kind: string): Record<ISODate, number> => {
      if (goalId === 'std:atividades') return stdAch.revenue;
      if (goalId === 'std:reunioes') return stdAch.meetings;
      if (goalId === 'std:leads') return stdAch.orders;
      return kind === 'activities'
        ? (activityPerDay.get(pair.client_id) ?? {})
        : kind === 'prospections'
          ? (prospectionPerDay.get(pair.client_id) ?? {})
          : kind === 'meetings'
            ? (meetingPerDay.get(pk) ?? {})
            : (manualByGoal.get(goalId) ?? {});
    };
    // Dados REAIS das padrão (Pipedrive), só para comparar com o auto-reportado.
    const realPerDayFor = (goalId: string): Record<ISODate, number> | null => {
      if (goalId === 'std:atividades') return activityPerDay.get(pair.client_id) ?? {};
      if (goalId === 'std:reunioes') return meetingPerDay.get(pk) ?? {};
      if (goalId === 'std:leads') return prospectionPerDay.get(pair.client_id) ?? {};
      return null;
    };

    const stdDefs: { goalId: string; name: string; kind: string; dailyTarget: number }[] = [
      { goalId: 'std:atividades', name: 'Atividades', kind: 'activities', dailyTarget: effDailyTarget(isAuto(cfg?.use_auto_calculated_revenue), cfg?.override_daily_revenue, stdTgt.revenue) },
      { goalId: 'std:reunioes', name: 'Reuniões Marcadas', kind: 'meetings', dailyTarget: effDailyTarget(isAuto(cfg?.use_auto_calculated_meetings), cfg?.override_daily_meetings, stdTgt.meetings) },
      { goalId: 'std:leads', name: 'Leads Validados', kind: 'prospections', dailyTarget: effDailyTarget(isAuto(cfg?.use_auto_calculated_orders), cfg?.override_daily_orders, stdTgt.orders) },
    ].filter((d) => d.dailyTarget > 0);

    const buildMetric = (goalId: string, name: string, kind: string, dailyTarget: number, monthlyTarget = 0): SdrMetricWeekly => {
      const perDay = perDayFor(goalId, kind);
      const monthTarget = monthlyTarget || dailyTarget * monthDays.length;
      const monthRealized = sumDays(perDay, closedDays);
      const real = realPerDayFor(goalId);
      return {
        goalId,
        name,
        kind,
        weekRealized: sumDays(perDay, reviewWeekDays),
        weekTarget: dailyTarget * reviewWeekDays.length,
        monthRealized,
        monthTarget,
        projection: projectMonthClose(monthTarget, monthRealized, perDay, closedDays, remainingDays, thresholds),
        ...(real ? { weekRealizedReal: sumDays(real, reviewWeekDays), monthRealizedReal: sumDays(real, closedDays) } : {}),
      };
    };

    // Constrói TODAS as métricas em uma lista flat, e depois aninha as submetas
    // (metas com parent_goal_id ou parent_std_metric) dentro do card do pai —
    // mesmo padrão da Reunião Diária.
    const stdMetrics: SdrMetricWeekly[] = stdDefs.map((d) =>
      buildMetric(d.goalId, d.name, d.kind, d.dailyTarget),
    );
    const customMetrics = personGoals.map((goal) => ({
      metric: buildMetric(
        goal.id,
        goal.goal_name,
        classifyGoal(goal),
        Number(goal.daily_target ?? 0),
        Number(goal.monthly_target ?? 0),
      ),
      parentGoalId: goal.parent_goal_id ?? null,
      parentStdMetric: goal.parent_std_metric ?? null,
    }));

    const STD_BY_METRIC: Record<string, string> = {
      meetings: 'std:reunioes',
      orders: 'std:leads',
      revenue: 'std:atividades',
    };

    // Índice de pais pelo id (std ou custom).
    const parentById = new Map<string, SdrMetricWeekly>();
    for (const m of stdMetrics) parentById.set(m.goalId, m);
    for (const c of customMetrics) {
      if (!c.parentGoalId && !c.parentStdMetric) parentById.set(c.metric.goalId, c.metric);
    }

    // Anexa cada filho ao pai correspondente.
    for (const c of customMetrics) {
      const parentKey = c.parentGoalId ?? (c.parentStdMetric ? STD_BY_METRIC[c.parentStdMetric] : null);
      if (!parentKey) continue;
      const parent = parentById.get(parentKey);
      if (!parent) continue;
      (parent.subgoals ??= []).push(c.metric);
    }

    // Métricas top-level: std (sempre, para exibir mesmo com meta 0 quando tem
    // submetas) + custom que não são filhas de ninguém.
    const metrics: SdrMetricWeekly[] = [
      ...stdMetrics.filter((m) => m.weekTarget > 0 || m.monthTarget > 0 || (m.subgoals && m.subgoals.length > 0)),
      ...customMetrics
        .filter((c) => !c.parentGoalId && !c.parentStdMetric)
        .map((c) => c.metric),
    ];
    if (metrics.length === 0) continue;

    // semáforo da semana fechada (limiares do check-in diário)
    const weekRatios = metrics
      .filter((m) => m.weekTarget > 0)
      .map((m) => m.weekRealized / m.weekTarget);
    const worstWeekRatio = weekRatios.length > 0 ? Math.min(...weekRatios) : 1;
    const weekColor = dailyColor(worstWeekRatio);
    const worstMetric = metrics[weekRatios.indexOf(worstWeekRatio)];

    // histórico semanal com anotações de mudança de meta
    const personChanges = goalChanges.filter(
      (c) => c.user_id === pair.user_id && c.client_id === pair.client_id,
    );
    const weekRows: SdrWeekRow[] = historyWeeks
      .filter((w) => w.closed)
      .map((w) => {
        const days = businessDaysBetween(w.start, w.end, holidaySet);
        const values = metrics.map((m) => ({
          realized: sumDays(perDayFor(m.goalId, m.kind), days),
          target: (m.weekTarget / Math.max(1, reviewWeekDays.length)) * days.length,
        }));
        const ratios = values.filter((v) => v.target > 0).map((v) => v.realized / v.target);
        const rowColor = ratios.length > 0 ? dailyColor(Math.min(...ratios)) : 'green';
        const rowChanges: GoalChangeVM[] = personChanges
          .filter((c) => {
            const day = toISODate(new Date(c.changed_at));
            return day >= w.start && day <= w.end;
          })
          .map((c) => ({
            field: c.field,
            oldValue: c.old_value != null ? Number(c.old_value) : null,
            newValue: c.new_value != null ? Number(c.new_value) : null,
            reason: c.reason,
            changedAt: c.changed_at,
            changedByName: c.changed_by
              ? (profileById.get(c.changed_by)?.full_name ?? null)
              : null,
          }));
        return { week: w, values, color: rowColor, goalChanges: rowChanges };
      });

    // conversões e rastro reunião -> receita, separado por papel.
    // MARCOU (scheduled_by) = atuação como SDR; FEZ (performer) = atuação como AE.
    const scheduledMeetings = meetingsRows.filter(
      (m) => m.scheduled_by_user_id === pair.user_id && m.client_id === pair.client_id,
    );
    const performedMeetings = meetingsRows.filter(
      (m) => m.performer_user_id === pair.user_id && m.client_id === pair.client_id,
    );
    // Conversões da reunião descrevem o funil do SDR → base = reuniões que ele MARCOU.
    const booked = scheduledMeetings.length;
    const held = scheduledMeetings.filter((m) => m.status === 'completed').length;
    const noShow = scheduledMeetings.filter((m) => m.status === 'no_show').length;
    const activityMetric = metrics.find((m) => m.kind === 'activities');
    const monthActivities = activityMetric?.monthRealized ?? 0;

    const asScheduler = buildOrigin(scheduledMeetings, cMonth.start, cMonth.end);
    const asPerformer = buildOrigin(performedMeetings, cMonth.start, cMonth.end);
    // Negócios (qualquer status) originados das reuniões marcadas → realizada→negócio.
    const schedDealCount = new Set(
      scheduledMeetings.flatMap((m) => dealIdsByMeeting.get(m.id) ?? []),
    ).size;

    const meetingsMetric = metrics.find((m) => m.kind === 'meetings');
    sdrs.push({
      userId: pair.user_id,
      clientId: pair.client_id,
      name: profile.full_name ?? profile.email,
      clientName,
      currency: clientCurrency.get(pair.client_id) ?? 'BRL',
      metrics,
      weekColor,
      weekReason:
        weekColor === 'green'
          ? 'Semana na meta'
          : `${worstMetric?.name ?? 'Métrica'} em ${Math.round(worstWeekRatio * 100)}% da semana`,
      weeks: weekRows,
      conversions: {
        activitiesToMeetings:
          monthActivities > 0 ? (meetingsMetric?.monthRealized ?? booked) / monthActivities : null,
        meetingsHeldRate: held + noShow > 0 ? held / (held + noShow) : null,
        heldToDeals: held > 0 ? schedDealCount / held : null,
      },
      origin: { asScheduler, asPerformer },
      notes: notes
        .filter((n) => n.user_id === pair.user_id && (!n.client_id || n.client_id === pair.client_id))
        .map((n) => ({
          id: n.id,
          category: n.category_id ? (categoryById.get(n.category_id) ?? null) : null,
          description: n.description,
          isImpediment: n.is_impediment,
          ownerName: n.owner_name,
          dueDate: n.due_date,
          weekEndDate: n.week_end_date,
        })),
    });
  }
  sdrs.sort((a, b) => (a.weekColor === b.weekColor ? 0 : a.weekColor === 'red' ? -1 : b.weekColor === 'red' ? 1 : a.weekColor === 'yellow' ? -1 : 1));

  // --- AEs (account executives) ------------------------------------------------
  // Agregado por AE: receita realizada/meta da semana fechada + mês + projeção.
  // Papel AE = override por conta → função do perfil → tem alocação de receita.
  const aes: AeWeeklyVM[] = [];
  for (const pair of sdrSettings) {
    const profile = profileById.get(pair.user_id);
    const clientName = clientById.get(pair.client_id);
    if (!profile || !clientName) continue;
    if (String(profile.is_active) === 'false') continue;
    const alloc = allocOf(pair.client_id, pair.user_id);
    const role = roleByPair.get(`${pair.client_id}:${pair.user_id}`) ?? profile.sales_function ?? (alloc > 0 ? 'ae' : 'sdr');
    if (role !== 'ae') continue;

    const holidaySet = holidaysByClient.get(pair.client_id) ?? new Set<ISODate>();
    const cMonth = monthOf(pair.client_id);
    const monthDays = businessDaysBetween(cMonth.start, cMonth.end, holidaySet);
    const closedDays = monthDays.filter((d) => d <= reviewWeekEnd);
    const remainingDays = monthDays.length - closedDays.length;
    const weeks = weeksOfMonth(cMonth.start, cMonth.end, reviewWeekEnd);
    const closedWeeksAe = weeks.filter((w) => w.closed);
    const reviewWeek = closedWeeksAe[closedWeeksAe.length - 1];
    const reviewWeekDays = reviewWeek ? businessDaysBetween(reviewWeek.start, reviewWeek.end, holidaySet) : [];

    const revPerDay = clientRevenuePerDay.get(pair.client_id) ?? {};
    // Meta do AE: alocação dele; sem alocação, a meta total da conta.
    const monthTarget = alloc > 0 ? alloc : (accountMonthTargetByClient.get(pair.client_id) ?? 0);
    const monthRealized = sumDays(revPerDay, closedDays);
    const weekRealized = sumDays(revPerDay, reviewWeekDays);
    const weekTarget = monthDays.length > 0 ? (monthTarget * reviewWeekDays.length) / monthDays.length : 0;
    if (monthTarget <= 0 && monthRealized <= 0) continue;
    const projection = projectMonthClose(monthTarget, monthRealized, revPerDay, closedDays, remainingDays, thresholds);
    aes.push({
      userId: pair.user_id,
      clientId: pair.client_id,
      name: profile.full_name ?? profile.email,
      clientName,
      currency: clientCurrency.get(pair.client_id) ?? 'BRL',
      weekRealized,
      weekTarget,
      monthRealized,
      monthTarget,
      projection,
      weekColor: weeklySemaphore(projection, thresholds),
    });
  }
  aes.sort((a, b) => (a.weekColor === b.weekColor ? b.monthTarget - a.monthTarget : a.weekColor === 'red' ? -1 : b.weekColor === 'red' ? 1 : a.weekColor === 'yellow' ? -1 : 1));

  // --- compromissos da semana anterior + 1:1s ----------------------------------
  const weekMs = 7 * 86400000;
  const prevCommitments: CommitmentVM[] = [
    ...commitments.map((c) => ({
      id: c.id,
      description: c.description,
      ownerName: c.owner_name,
      dueDate: c.due_date,
      status: c.status as CommitmentVM['status'],
      weekEndDate: c.week_end_date,
      ageWeeks: Math.max(
        0,
        Math.round((new Date(reviewWeekEnd).getTime() - new Date(c.week_end_date).getTime()) / weekMs),
      ),
      linkLabel: c.client_id
        ? (clientById.get(c.client_id) ?? null)
        : c.sdr_user_id
          ? (profileById.get(c.sdr_user_id)?.full_name ?? null)
          : null,
      source: 'weekly' as const,
    })),
    // 1:1 (one_on_one_requests) NÃO entram mais nos compromissos da semana: são
    // pedidos de conversa auto-criados na Reunião Diária (pessoa vermelha), não
    // compromissos assumidos. Compromissos = só weekly_commitments.
  ].sort((a, b) => (a.status === b.status ? b.ageWeeks - a.ageWeeks : a.status === 'open' ? -1 : 1));

  // --- pendências de pré-trabalho ------------------------------------------------
  const pendingPlans = accounts
    .filter((a) => a.needsPlan && !a.hasPlan)
    .map((a) => a.clientName);

  const weeks = weeksOfMonth(month.start, month.end, reviewWeekEnd);
  const weekIndex = weeks.filter((w) => w.closed).length;
  const monthLabel = fromMonthLabel(reviewWeekEnd);
  const defaultHolidays = new Set<ISODate>();
  const remainingBusinessDays = businessDaysBetween(month.start, month.end, defaultHolidays).filter(
    (d) => d > reviewWeekEnd,
  ).length;

  return {
    reviewWeekEnd,
    weekIndex,
    monthLabel,
    remainingBusinessDays,
    accounts,
    sdrs,
    aes,
    prevCommitments,
    thresholds,
    weeks,
    pendingPlans,
  };
}

function fromMonthLabel(iso: ISODate): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
}

export function useWeeklyReview() {
  const today = toISODate(new Date());
  return useQuery({
    queryKey: ['weekly-review', today],
    queryFn: () => loadWeeklyReview(today),
    staleTime: 60_000,
  });
}
