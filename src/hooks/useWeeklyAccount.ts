// Dados da Reunião Semanal POR CONTA.
//
// A nova estrutura da aba "Semanal" (Reunião Diária) é uma view por conta:
// tendência de receita 3 meses → indicadores semana/mês → quebra por funil
// (com pedidos da semana e atividades) → bloco New Clients (reuniões marcadas,
// leads, realizadas/no-show) → checkouts dos SDRs da semana.
//
// Toda a matemática de meta/esperado/projeção reusa src/lib/weeklyReview.ts
// (esperado pro-rata por dias úteis reais; projeção = realizado + ritmo
// recente × dias úteis restantes; semáforo configurável em app_settings).

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  businessDaysBetween,
  toISODate,
  type ISODate,
} from '@/lib/businessDays';
import {
  DEFAULT_THRESHOLDS,
  expectedAccumulated,
  lastClosedFriday,
  projectMonthClose,
  weeklySemaphore,
  weeksOfMonth,
  type ProjectionResult,
  type SemaphoreThresholds,
} from '@/lib/weeklyReview';
import type { StatusColor } from '@/lib/dailyMeetingStatus';
import { getClientCycleIso } from '@/lib/clientCycle';
import { parseJsonField } from '@/lib/parseJsonField';

// ---------------------------------------------------------------------------
// View models
// ---------------------------------------------------------------------------

export interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

export interface RevenueTrendPoint {
  key: string; // yyyy-Www
  label: string; // "W29"
  revenue: number;
}

export interface WeekOrderVM {
  id: string;
  title: string;
  amount: number;
  wonDate: ISODate;
}

export interface AccountFunnelVM {
  pipelineId: string;
  name: string;
  monthTarget: number;
  realized: number;
  expected: number;
  gap: number; // esperado - realizado (positivo = atrás)
  projection: ProjectionResult;
  color: StatusColor;
  weekRealized: number;
  weekOrders: WeekOrderVM[]; // pedidos (won) da semana fechada
}

export interface RevenueIndicator {
  weekRealized: number;
  weekExpected: number;
  monthRealized: number;
  monthTarget: number;
  monthExpected: number;
  projection: ProjectionResult;
  color: StatusColor;
}

export interface OrdersIndicator {
  weekCount: number;
  monthCount: number;
  monthTarget: number | null; // orders_target do planejamento (null = sem meta)
  projection: ProjectionResult;
  color: StatusColor | null;
}

export interface LeadsChartPoint {
  day: ISODate;
  label: string; // "dd/MM"
  added: number; // adicionados NO dia (não acumulado — mostra a variação)
  expectedPerDay: number | null; // meta diária (pace); null sem meta
}

export interface CountCardVM {
  target: number | null;
  realized: number;
  projection: ProjectionResult;
  color: StatusColor | null; // null sem meta (sem semáforo)
  /**
   * De onde veio a meta: do planejamento mensal ou da soma das metas diárias
   * dos check-ins (fallback). Sem isso o número vira dúvida na reunião.
   */
  targetSource: 'planning' | 'checkin' | null;
}

export interface NewClientsBlockVM {
  hasPipeline: boolean;
  booked: CountCardVM; // reuniões MARCADAS no mês (created_at)
  leads: CountCardVM; // deals criados no funil New Clients (sem Base/Reactivation)
  leadsChart: LeadsChartPoint[];
  held: number; // realizadas no mês
  noShow: number;
  rescheduled: number;
  /** Todas as reuniões do período — base do % de no-show, como na aba Reuniões. */
  totalMeetings: number;
  weekBooked: number; // marcadas na semana fechada
}

// As MESMAS metas que a pessoa vê na Reunião Diária (useDailyMeeting): as 3
// padrão com mapeamento legado de colunas (Atividades↔revenue, Reuniões
// Marcadas↔meetings, Leads Validados↔orders) + metas custom de
// daily_checkin_goals, com submetas aninhadas (pai = soma das filhas).
export interface CheckoutMetricVM {
  goalId: string;
  name: string;
  dailyTarget: number; // meta diária efetiva atual (fallback p/ dias sem snapshot)
  perDay: Record<ISODate, number>; // realizado por dia (check-out)
  perDayTarget: Record<ISODate, number>; // meta daquele dia (snapshot do log)
  weekAchieved: number;
  weekTarget: number; // soma das metas dos dias com log na semana
  subgoals?: CheckoutMetricVM[];
}

export interface SdrCheckoutVM {
  userId: string;
  name: string;
  days: { logDate: ISODate; hasCheckout: boolean }[];
  metrics: CheckoutMetricVM[];
}

// Escopo da apresentação: a Semanal fecha na sexta da semana; a Mensal usa o
// mesmo hook, mas agrega por semana do mês e desenha a receita por mês do ano.
export type AccountReviewScope = 'weekly' | 'monthly';

// Semana do mês na visão Mensal. `partial` explica por que uma semana pode ter
// número menor que as outras — sem isso, uma semana de feriado ou a semana
// corrente parecem queda de performance.
export interface MonthWeekVM {
  index: number; // 1-based ("S1")
  label: string; // "S1 · 01–05/08"
  start: ISODate;
  end: ISODate;
  businessDays: number; // dias úteis reais (já sem feriados)
  expectedBusinessDays: number; // dias úteis de uma semana cheia no mês (5)
  closed: boolean; // a semana já terminou
  partial: null | 'holiday' | 'in_progress' | 'not_started' | 'month_edge';
}

export interface WeeklyAccountData {
  scope: AccountReviewScope;
  /** Semanas do mês (sempre preenchido; a visão Mensal desenha os cards a partir daqui). */
  monthWeeks: MonthWeekVM[];
  clientId: string;
  clientName: string;
  currency: string;
  reviewWeekEnd: ISODate; // sexta da semana fechada
  weekStart: ISODate; // segunda da mesma semana
  weekIndex: number; // "Semana N" do mês
  monthLabel: string; // "julho de 2026"
  cycleStart: ISODate;
  cycleEnd: ISODate;
  revenueTrend: RevenueTrendPoint[];
  revenue: RevenueIndicator;
  orders: OrdersIndicator;
  funnels: AccountFunnelVM[];
  funnelRefs: { id: string; name: string }[]; // p/ WeekOverWeekRevenue
  newClients: NewClientsBlockVM;
  checkouts: SdrCheckoutVM[];
  thresholds: SemaphoreThresholds;
}

// ---------------------------------------------------------------------------

const NEW_CLIENT_RE = /new\s*client/i;
// Mesma definição do card "Clientes prospectados" (MeetingMetrics/portal):
// deals criados no funil New Clients, excluindo stage "Base" e label
// "Reactivation".
const EXCLUDED_STAGE = 'base';
const EXCLUDED_LABEL = 'reactivation';
const TREND_WEEKS = 13; // ~3 meses
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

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

function isoWeekKey(d: Date): { key: string; label: string } {
  // Semana ISO: quinta-feira da semana define o ano.
  const t = new Date(d);
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const week1 = new Date(t.getFullYear(), 0, 4);
  const week = 1 + Math.round(((t.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return { key: `${t.getFullYear()}-W${String(week).padStart(2, '0')}`, label: `W${week}` };
}

function mondayOf(iso: ISODate): ISODate {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

function countCard(
  target: number | null,
  perDay: Record<ISODate, number>,
  closedDays: ISODate[],
  remainingDays: number,
  thresholds: SemaphoreThresholds,
  targetSource: CountCardVM['targetSource'] = null,
): CountCardVM {
  const realized = sumDays(perDay, closedDays);
  const projection = projectMonthClose(target ?? 0, realized, perDay, closedDays, remainingDays, thresholds);
  return {
    target,
    realized,
    projection,
    color: target != null && target > 0 ? weeklySemaphore(projection, thresholds) : null,
    targetSource: target != null && target > 0 ? targetSource : null,
  };
}

// ---------------------------------------------------------------------------

export function useActiveAccounts() {
  return useQuery({
    queryKey: ['weekly-account-options'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AccountOption[]> => {
      const { data, error } = await supabase
        .from('clients')
        .select('id, name, currency')
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return (data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        currency: (c as { currency?: string | null }).currency ?? 'BRL',
      }));
    },
  });
}

async function loadWeeklyAccount(
  clientId: string,
  today: ISODate,
  scope: AccountReviewScope = 'weekly',
): Promise<WeeklyAccountData> {
  const isMonthly = scope === 'monthly';
  const reviewWeekEnd = lastClosedFriday(today);
  const weekStart = mondayOf(reviewWeekEnd);
  const cycle = getClientCycleIso(clientId, reviewWeekEnd);
  const cycleEndDate = new Date(`${cycle.end}T12:00:00`);
  const [cycleMonth, cycleYear] = [cycleEndDate.getMonth() + 1, cycleEndDate.getFullYear()];

  // Janela do gráfico: 13 semanas ISO na Semanal; o ano inteiro na Mensal, que
  // desenha receita por mês (jan–dez) em vez de por semana.
  const trendStart = isMonthly
    ? (`${cycleYear}-01-01` as ISODate)
    : mondayOf(
        toISODate(new Date(new Date(`${weekStart}T12:00:00`).getTime() - (TREND_WEEKS - 1) * 7 * 86400000)),
      );
  const fetchStart = trendStart < cycle.start ? trendStart : cycle.start;
  // Os check-outs da Mensal são agregados por semana do mês, então os logs
  // precisam cobrir o ciclo inteiro — na Semanal basta a semana fechada.
  const logsStart = isMonthly ? cycle.start : weekStart;

  const [
    clientRes,
    settingsRow,
    holidayRows,
    targets,
    pipelines,
    stages,
    planningRes,
    checkinTargetRows,
    wonDeals,
    meetings,
    logs,
    checkinSettings,
    profilesRes,
    goalRows,
  ] = await Promise.all([
    supabase.from('clients').select('id, name, currency').eq('id', clientId).single(),
    supabase.from('app_settings').select('value').eq('key', 'weekly_semaphore').maybeSingle(),
    supabase
      .from('company_holidays')
      .select('holiday_date')
      .eq('client_id', clientId)
      .gte('holiday_date', fetchStart)
      .lte('holiday_date', cycle.end),
    supabase
      .from('pipeline_monthly_targets')
      .select('pipeline_pipedrive_id, revenue_target')
      .eq('client_id', clientId)
      .eq('month', cycleMonth)
      .eq('year', cycleYear)
      .then((r) => r.data ?? []),
    supabase
      .from('pipedrive_pipelines')
      .select('pipedrive_id, name')
      .eq('client_id', clientId)
      .then((r) => r.data ?? []),
    supabase
      .from('pipedrive_stages')
      .select('pipedrive_id, name')
      .eq('client_id', clientId)
      .then((r) => r.data ?? []),
    supabase
      .from('monthly_planning')
      .select('meetings_target, orders_target, expected_prospects, revenue_target')
      .eq('client_id', clientId)
      .eq('month', cycleMonth)
      .eq('year', cycleYear)
      .maybeSingle(),
    // Metas diárias dos check-ins do MÊS, usadas quando o planejamento não tem
    // meta cadastrada. Query própria porque os logs de check-out acima cobrem
    // só a semana no escopo semanal — aqui precisamos do ciclo inteiro.
    fetchAll<{ daily_meetings_target: number | null; daily_orders_target: number | null }>((f, t) =>
      supabase
        .from('daily_checkin_logs')
        .select('daily_meetings_target, daily_orders_target')
        .eq('client_id', clientId)
        .gte('log_date', cycle.start)
        .lte('log_date', reviewWeekEnd)
        .range(f, t),
    ),
    fetchAll<{
      id: string;
      title: string | null;
      amount: number | null;
      won_date: string | null;
      pipeline_id: string | null;
    }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('id, title, amount, won_date, pipeline_id')
        .eq('client_id', clientId)
        .eq('status', 'won')
        .gte('won_date', fetchStart)
        .lte('won_date', cycle.end)
        .range(f, t),
    ),
    fetchAll<{ id: string; created_at: string; status: string }>((f, t) =>
      supabase
        .from('meetings')
        .select('id, created_at, status')
        .eq('client_id', clientId)
        .gte('created_at', `${cycle.start}T00:00:00`)
        .lte('created_at', `${cycle.end}T23:59:59`)
        .range(f, t),
    ),
    fetchAll<{
      user_id: string;
      log_date: string;
      checkout_at: string | null;
      daily_meetings_target: number | null;
      daily_orders_target: number | null;
      daily_revenue_target: number | null;
      checkout_meetings_achieved: number | null;
      checkout_orders_achieved: number | null;
      checkout_revenue_achieved: number | null;
      checkout_custom_goals_achieved: unknown;
      custom_goals_targets: unknown;
    }>((f, t) =>
      supabase
        .from('daily_checkin_logs')
        .select(
          'user_id, log_date, checkout_at, daily_meetings_target, daily_orders_target, daily_revenue_target, checkout_meetings_achieved, checkout_orders_achieved, checkout_revenue_achieved, checkout_custom_goals_achieved, custom_goals_targets',
        )
        .eq('client_id', clientId)
        .gte('log_date', logsStart)
        .lte('log_date', reviewWeekEnd)
        .range(f, t),
    ),
    supabase
      .from('daily_checkin_settings')
      .select(
        'user_id, sales_function, override_daily_meetings, override_daily_orders, override_daily_revenue, use_auto_calculated_meetings, use_auto_calculated_orders, use_auto_calculated_revenue',
      )
      .eq('client_id', clientId)
      // boolean no banco, mas o types.ts o tipa como string (ver useDailyMeeting)
      .eq('checkin_enabled', true as unknown as string)
      .then((r) => r.data ?? []),
    supabase.from('profiles').select('id, full_name, email, sales_function'),
    fetchAll<{
      id: string;
      user_id: string;
      goal_name: string;
      daily_target: number | string | null;
      parent_goal_id: string | null;
      parent_std_metric: string | null;
    }>((f, t) =>
      supabase
        .from('daily_checkin_goals')
        .select('id, user_id, goal_name, daily_target, parent_goal_id, parent_std_metric')
        .eq('client_id', clientId)
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('sort_order')
        .range(f, t),
    ),
  ]);

  if (clientRes.error) throw clientRes.error;
  const client = clientRes.data;
  const currency = (client as { currency?: string | null }).currency ?? 'BRL';
  const thresholds: SemaphoreThresholds = {
    ...DEFAULT_THRESHOLDS,
    ...((settingsRow.data?.value as Partial<SemaphoreThresholds>) ?? {}),
  };
  const holidaySet = new Set<ISODate>((holidayRows.data ?? []).map((h) => h.holiday_date));
  const pipelineNameById = new Map(pipelines.map((p) => [p.pipedrive_id, p.name]));
  const stageNameById = new Map(stages.map((s) => [s.pipedrive_id, s.name]));

  // --- calendário do ciclo ---------------------------------------------------
  const monthDays = businessDaysBetween(cycle.start, cycle.end, holidaySet);
  const closedDays = monthDays.filter((d) => d <= reviewWeekEnd);
  const remainingDays = monthDays.length - closedDays.length;
  const weeks = weeksOfMonth(cycle.start, cycle.end, reviewWeekEnd);
  const weekIndex = weeks.find((w) => w.end === reviewWeekEnd)?.index ?? weeks.filter((w) => w.closed).length;
  const weekDays = businessDaysBetween(weekStart, reviewWeekEnd, holidaySet).filter((d) =>
    monthDays.includes(d),
  );
  const monthLabel = cycleEndDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  // Semanas do mês com o porquê de uma semana render menos que as outras:
  //   in_progress -> ainda está correndo (só parte dos dias aconteceu);
  //   holiday     -> feriado derrubou dias úteis;
  //   month_edge  -> semana cortada pelo início/fim do mês.
  // Sem isso, a leitura natural de um número menor é "caiu a performance".
  const monthWeeks: MonthWeekVM[] = weeks.map((w) => {
    const days = businessDaysBetween(w.start, w.end, holidaySet);
    // Dias úteis do recorte ignorando feriados: separa "semana cortada pelo
    // mês" de "semana cheia que perdeu dia por feriado".
    const spanDays = businessDaysBetween(w.start, w.end, new Set<ISODate>());
    const partial: MonthWeekVM['partial'] =
      w.start > reviewWeekEnd
        ? 'not_started' // semana futura: card vazio por não ter acontecido ainda
        : !w.closed
          ? 'in_progress'
          : days.length < spanDays.length
            ? 'holiday'
            : spanDays.length < 5
              ? 'month_edge'
              : null;
    return {
      index: w.index,
      label: `S${w.index} · ${w.start.slice(8, 10)}–${w.end.slice(8, 10)}/${w.end.slice(5, 7)}`,
      start: w.start,
      end: w.end,
      businessDays: days.length,
      expectedBusinessDays: 5,
      closed: w.closed,
      partial,
    };
  });

  // --- receita (todos os funis com ganho; os sem meta entram com meta 0) -----
  // Antes o escopo era só "funis com meta" e a receita dos demais sumia do
  // total, divergindo do Dashboard (que soma tudo). Agora todo deal ganho
  // entra e cada funil sem meta ganha linha própria em `funnels`.
  const targetPipelineIds = new Set(targets.map((t) => t.pipeline_pipedrive_id));
  const scoped = wonDeals;

  const revenuePerDay: Record<ISODate, number> = {};
  const ordersPerDay: Record<ISODate, number> = {};
  for (const d of scoped) {
    if (!d.won_date) continue;
    revenuePerDay[d.won_date] = (revenuePerDay[d.won_date] ?? 0) + Number(d.amount ?? 0);
    ordersPerDay[d.won_date] = (ordersPerDay[d.won_date] ?? 0) + 1;
  }

  const monthTarget = targets.reduce((acc, t) => acc + Number(t.revenue_target ?? 0), 0);
  const monthRealized = sumDays(revenuePerDay, closedDays);
  const monthExpected = expectedAccumulated(monthTarget, closedDays.length, monthDays.length);
  const projection = projectMonthClose(monthTarget, monthRealized, revenuePerDay, closedDays, remainingDays, thresholds);

  const revenue: RevenueIndicator = {
    weekRealized: sumDays(revenuePerDay, weekDays),
    weekExpected: expectedAccumulated(monthTarget, weekDays.length, monthDays.length),
    monthRealized,
    monthTarget,
    monthExpected,
    projection,
    color: weeklySemaphore(projection, thresholds),
  };

  const planning = planningRes.data;
  const ordersTarget = planning?.orders_target != null ? Number(planning.orders_target) : null;
  const ordersProjection = projectMonthClose(
    ordersTarget ?? 0,
    sumDays(ordersPerDay, closedDays),
    ordersPerDay,
    closedDays,
    remainingDays,
    thresholds,
  );
  const orders: OrdersIndicator = {
    weekCount: sumDays(ordersPerDay, weekDays),
    monthCount: sumDays(ordersPerDay, closedDays),
    monthTarget: ordersTarget,
    projection: ordersProjection,
    color: ordersTarget != null && ordersTarget > 0 ? weeklySemaphore(ordersProjection, thresholds) : null,
  };

  // --- gráfico de tendência ---------------------------------------------------
  // Semanal: receita por semana ISO nas últimas 13 semanas.
  // Mensal: receita por MÊS do ano corrente (jan–dez), mesma linha e cores.
  const trendWeeks: RevenueTrendPoint[] = [];
  if (isMonthly) {
    // Só até o mês em revisão: meses que ainda não chegaram entrariam zerados
    // e desenhariam uma queda que não aconteceu. Ano passado mostra os 12.
    const lastTrendMonth = cycleYear < Number(today.slice(0, 4)) ? 12 : cycleMonth;
    for (let m = 1; m <= lastTrendMonth; m++) {
      const key = `${cycleYear}-${String(m).padStart(2, '0')}`;
      trendWeeks.push({
        key,
        label: MONTH_SHORT[m - 1],
        revenue: 0,
      });
    }
    const trendByKey = new Map(trendWeeks.map((w) => [w.key, w]));
    for (const d of scoped) {
      if (!d.won_date || d.won_date > reviewWeekEnd) continue;
      const mk = trendByKey.get(d.won_date.slice(0, 7));
      if (mk) mk.revenue += Number(d.amount ?? 0);
    }
  } else {
    for (let i = 0; i < TREND_WEEKS; i++) {
      const monday = new Date(`${trendStart}T12:00:00`);
      monday.setDate(monday.getDate() + i * 7);
      const { key, label } = isoWeekKey(monday);
      trendWeeks.push({ key, label, revenue: 0 });
    }
    const trendByKey = new Map(trendWeeks.map((w) => [w.key, w]));
    for (const d of scoped) {
      if (!d.won_date || d.won_date > reviewWeekEnd) continue;
      const wk = trendByKey.get(isoWeekKey(new Date(`${d.won_date}T12:00:00`)).key);
      if (wk) wk.revenue += Number(d.amount ?? 0);
    }
  }

  // --- quebra por funil ------------------------------------------------------
  // Funis com meta + funis que tiveram receita ganha no período sem meta
  // cadastrada (meta 0), para a soma das linhas fechar com o total.
  const extraFunnelIds = [
    ...new Set(
      wonDeals
        .filter(
          (d) =>
            d.pipeline_id &&
            !targetPipelineIds.has(d.pipeline_id) &&
            Number(d.amount ?? 0) > 0,
        )
        .map((d) => d.pipeline_id as string),
    ),
  ];
  const funnelSpecs: { pipelineId: string; target: number }[] = [
    ...targets.map((t) => ({
      pipelineId: t.pipeline_pipedrive_id,
      target: Number(t.revenue_target ?? 0),
    })),
    ...extraFunnelIds.map((pipelineId) => ({ pipelineId, target: 0 })),
  ];

  const funnels: AccountFunnelVM[] = funnelSpecs.map((t) => {
    const fTarget = t.target;
    const fDeals = wonDeals.filter((d) => d.pipeline_id === t.pipelineId && d.won_date);
    const fPerDay: Record<ISODate, number> = {};
    for (const d of fDeals) fPerDay[d.won_date!] = (fPerDay[d.won_date!] ?? 0) + Number(d.amount ?? 0);
    const fRealized = sumDays(fPerDay, closedDays);
    const fExpected = expectedAccumulated(fTarget, closedDays.length, monthDays.length);
    const fProjection = projectMonthClose(fTarget, fRealized, fPerDay, closedDays, remainingDays, thresholds);
    const weekOrders = fDeals
      .filter((d) => d.won_date! >= weekStart && d.won_date! <= reviewWeekEnd)
      .sort((a, b) => (a.won_date! < b.won_date! ? 1 : -1))
      .map((d) => ({
        id: d.id,
        title: d.title?.trim() || 'Negócio sem título',
        amount: Number(d.amount ?? 0),
        wonDate: d.won_date! as ISODate,
      }));
    return {
      pipelineId: t.pipelineId,
      name: pipelineNameById.get(t.pipelineId) ?? t.pipelineId,
      monthTarget: fTarget,
      realized: fRealized,
      expected: fExpected,
      gap: fExpected - fRealized,
      projection: fProjection,
      color: weeklySemaphore(fProjection, thresholds),
      weekRealized: weekOrders.reduce((acc, o) => acc + o.amount, 0),
      weekOrders,
    };
  });

  // --- bloco New Clients -----------------------------------------------------
  const ncPipeline = pipelines.find((p) => NEW_CLIENT_RE.test(p.name ?? ''));

  const bookedPerDay: Record<ISODate, number> = {};
  let held = 0;
  let noShow = 0;
  let rescheduled = 0;
  let weekBooked = 0;
  // Base do % de no-show: TODAS as reuniões do período (inclusive pendentes),
  // mesma base do card No Show da aba Reuniões.
  const totalMeetings = meetings.length;
  for (const m of meetings) {
    const day = toISODate(new Date(m.created_at));
    if (day <= reviewWeekEnd) {
      bookedPerDay[day] = (bookedPerDay[day] ?? 0) + 1;
      if (day >= weekStart) weekBooked += 1;
    }
    if (m.status === 'completed') held += 1;
    else if (m.status === 'no_show') noShow += 1;
    else if (m.status === 'rescheduled') rescheduled += 1;
  }
  // Meta do mês: planejamento quando cadastrado; senão a soma das metas
  // diárias que a equipe recebeu nos check-ins (só os dias com log — não
  // projetamos dias sem check-in, para não inventar meta).
  const checkinMeetingsTarget = checkinTargetRows.reduce(
    (sum, r) => sum + Number(r.daily_meetings_target ?? 0),
    0,
  );
  const checkinOrdersTarget = checkinTargetRows.reduce(
    (sum, r) => sum + Number(r.daily_orders_target ?? 0),
    0,
  );
  const planningMeetingsTarget =
    planning?.meetings_target != null ? Number(planning.meetings_target) : null;
  const meetingsTarget =
    planningMeetingsTarget ?? (checkinMeetingsTarget > 0 ? checkinMeetingsTarget : null);
  const booked = countCard(
    meetingsTarget,
    bookedPerDay,
    closedDays,
    remainingDays,
    thresholds,
    planningMeetingsTarget != null ? 'planning' : 'checkin',
  );

  // Leads adicionados ao funil New Clients no mês (mesma regra do card
  // "Clientes prospectados": sem Base, sem Reactivation).
  let leadsPerDay: Record<ISODate, number> = {};
  if (ncPipeline) {
    const leadRows = await fetchAll<{
      pipedrive_add_time: string | null;
      stage: string | null;
      stage_id: string | null;
      label: string | null;
    }>((f, t) =>
      supabase
        .from('pipedrive_deals')
        .select('pipedrive_add_time, stage, stage_id, label')
        .eq('client_id', clientId)
        .eq('pipeline_id', ncPipeline.pipedrive_id)
        .gte('pipedrive_add_time', `${cycle.start}T00:00:00`)
        .lte('pipedrive_add_time', `${cycle.end}T23:59:59`)
        .range(f, t),
    );
    leadsPerDay = {};
    for (const d of leadRows) {
      if (!d.pipedrive_add_time) continue;
      const stageName = (d.stage ?? (d.stage_id ? stageNameById.get(d.stage_id) : null) ?? '')
        .trim()
        .toLowerCase();
      if (stageName === EXCLUDED_STAGE) continue;
      if ((d.label ?? '').toLowerCase().includes(EXCLUDED_LABEL)) continue;
      const day = toISODate(new Date(d.pipedrive_add_time));
      if (day > reviewWeekEnd) continue;
      leadsPerDay[day] = (leadsPerDay[day] ?? 0) + 1;
    }
  }
  // Idem para leads: planejamento (expected_prospects) e, sem ele, a soma das
  // metas diárias de leads dos check-ins (daily_orders_target).
  const planningLeadsTarget =
    planning?.expected_prospects != null ? Number(planning.expected_prospects) : null;
  const leadsTarget = planningLeadsTarget ?? (checkinOrdersTarget > 0 ? checkinOrdersTarget : null);
  const leads = countCard(
    ncPipeline ? leadsTarget : null,
    leadsPerDay,
    closedDays,
    remainingDays,
    thresholds,
    planningLeadsTarget != null ? 'planning' : 'checkin',
  );

  // Leads adicionados POR DIA do mês (até a semana fechada) — dia a dia, não
  // acumulado, para a variação aparecer. A referência é a meta diária (meta do
  // mês ÷ dias úteis), constante ao longo do mês.
  const expectedPerDay =
    leadsTarget != null && leadsTarget > 0 && monthDays.length > 0
      ? Math.round((leadsTarget / monthDays.length) * 10) / 10
      : null;
  // Semanal: um ponto por dia. Mensal: um ponto por SEMANA do mês — o mês
  // inteiro por dia vira um serrilhado ilegível (e zera todo fim de semana).
  // A meta do ponto acompanha os dias úteis reais da semana, então uma semana
  // de feriado não aparece como queda contra uma meta cheia.
  const leadsChart: LeadsChartPoint[] = isMonthly
    ? monthWeeks
        .filter((w) => w.businessDays > 0 && w.start <= reviewWeekEnd)
        .map((w) => {
          const days = businessDaysBetween(w.start, w.end, holidaySet).filter(
            (d) => d <= reviewWeekEnd,
          );
          return {
            day: w.start,
            label: w.label,
            added: days.reduce((acc, d) => acc + (leadsPerDay[d] ?? 0), 0),
            expectedPerDay:
              expectedPerDay != null
                ? Math.round(expectedPerDay * days.length * 10) / 10
                : null,
          };
        })
    : closedDays.map((day) => ({
        day,
        label: `${day.slice(8, 10)}/${day.slice(5, 7)}`,
        added: leadsPerDay[day] ?? 0,
        expectedPerDay,
      }));

  const newClients: NewClientsBlockVM = {
    hasPipeline: Boolean(ncPipeline),
    booked,
    leads,
    leadsChart,
    held,
    noShow,
    rescheduled,
    totalMeetings,
    weekBooked,
  };

  // --- checkouts dos SDRs da semana ------------------------------------------
  const profiles = profilesRes.data ?? [];
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const roleOverride = new Map(checkinSettings.map((s) => [s.user_id, s.sales_function]));
  const isSdr = (userId: string) => {
    const role = roleOverride.get(userId) ?? profileById.get(userId)?.sales_function;
    return role !== 'ae' && role !== 'developer'; // SDR (ou sem função definida)
  };

  const logsByUser = new Map<string, typeof logs>();
  for (const log of logs) {
    if (!isSdr(log.user_id)) continue;
    const arr = logsByUser.get(log.user_id) ?? [];
    arr.push(log);
    logsByUser.set(log.user_id, arr);
  }

  // Réplica da montagem de metas do SDR na Reunião Diária (useDailyMeeting):
  // realizado/meta por dia dos logs (std com mapeamento legado de colunas +
  // custom via JSONs), metas custom com submetas aninhadas (pai = soma), e
  // std visível só quando tem meta configurada ou submetas.
  type PerDay = Record<ISODate, number>;
  const manualByGoal = new Map<string, PerDay>();
  const customTargetByGoal = new Map<string, PerDay>();
  const stdAch = new Map<string, { meetings: PerDay; orders: PerDay; revenue: PerDay }>();
  const stdTgt = new Map<string, { meetings: PerDay; orders: PerDay; revenue: PerDay }>();
  const ensureStd = (m: typeof stdAch, k: string) => {
    let v = m.get(k);
    if (!v) { v = { meetings: {}, orders: {}, revenue: {} }; m.set(k, v); }
    return v;
  };
  for (const [userId, userLogs] of logsByUser) {
    for (const log of userLogs) {
      // JSONB chega como string via PostgREST — parseJsonField cobre os dois casos.
      const achieved = parseJsonField<{ id?: string; achieved?: number }>(log.checkout_custom_goals_achieved);
      for (const g of achieved) {
        if (!g?.id) continue;
        const rec = manualByGoal.get(g.id) ?? {};
        rec[log.log_date] = Number(g.achieved ?? 0);
        manualByGoal.set(g.id, rec);
      }
      const targetsSnap = parseJsonField<{ id?: string; daily_target?: number | string }>(log.custom_goals_targets);
      for (const t of targetsSnap) {
        if (!t?.id) continue;
        const rec = customTargetByGoal.get(t.id) ?? {};
        rec[log.log_date] = Number(t.daily_target ?? 0);
        customTargetByGoal.set(t.id, rec);
      }
      const a = ensureStd(stdAch, userId);
      a.meetings[log.log_date] = Number(log.checkout_meetings_achieved ?? 0);
      a.orders[log.log_date] = Number(log.checkout_orders_achieved ?? 0);
      a.revenue[log.log_date] = Number(log.checkout_revenue_achieved ?? 0);
      const t = ensureStd(stdTgt, userId);
      t.meetings[log.log_date] = Number(log.daily_meetings_target ?? 0);
      t.orders[log.log_date] = Number(log.daily_orders_target ?? 0);
      t.revenue[log.log_date] = Number(log.daily_revenue_target ?? 0);
    }
  }
  const settingsByUser = new Map(checkinSettings.map((s) => [s.user_id, s]));
  const isAuto = (v: unknown) => v === true || v === 'true';
  const lastTargetOf = (map: PerDay): number => {
    const days = Object.keys(map).filter((d) => (map[d] ?? 0) > 0).sort();
    return days.length ? map[days[days.length - 1]] : 0;
  };
  // Meta diária efetiva da métrica padrão: override manual do gestor ou, no
  // auto-cálculo, o último target gravado no log (igual ao effTarget da diária).
  const effTarget = (auto: boolean, override: unknown, map: PerDay): number =>
    auto ? lastTargetOf(map) : Number(override ?? 0);
  const sumPerDay = (maps: PerDay[]): PerDay => {
    const out: PerDay = {};
    for (const m of maps) for (const [d, v] of Object.entries(m)) out[d] = (out[d] ?? 0) + (Number(v) || 0);
    return out;
  };
  // Mapeamento legado de colunas: Atividades↔revenue, Reuniões Marcadas↔
  // meetings, Leads Validados↔orders (mesmos nomes da Reunião Diária).
  const STD_BY_METRIC: Record<string, string> = {
    meetings: 'std:reunioes',
    orders: 'std:leads',
    revenue: 'std:atividades',
  };

  const checkouts: SdrCheckoutVM[] = [...logsByUser.entries()]
    .map(([userId, userLogs]) => {
      const days = userLogs
        .sort((a, b) => (a.log_date < b.log_date ? -1 : 1))
        .map((log) => ({ logDate: log.log_date as ISODate, hasCheckout: Boolean(log.checkout_at) }));
      const loggedDates = days.map((d) => d.logDate);

      const cfg = settingsByUser.get(userId);
      const ach = stdAch.get(userId) ?? { meetings: {}, orders: {}, revenue: {} };
      const tgt = stdTgt.get(userId) ?? { meetings: {}, orders: {}, revenue: {} };
      type Def = Omit<CheckoutMetricVM, 'weekAchieved' | 'weekTarget' | 'subgoals'> & { subgoals?: Def[] };
      const defs: Def[] = [
        { goalId: 'std:atividades', name: 'Atividades', dailyTarget: effTarget(isAuto(cfg?.use_auto_calculated_revenue), cfg?.override_daily_revenue, tgt.revenue), perDay: ach.revenue, perDayTarget: tgt.revenue },
        { goalId: 'std:reunioes', name: 'Reuniões Marcadas', dailyTarget: effTarget(isAuto(cfg?.use_auto_calculated_meetings), cfg?.override_daily_meetings, tgt.meetings), perDay: ach.meetings, perDayTarget: tgt.meetings },
        { goalId: 'std:leads', name: 'Leads Validados', dailyTarget: effTarget(isAuto(cfg?.use_auto_calculated_orders), cfg?.override_daily_orders, tgt.orders), perDay: ach.orders, perDayTarget: tgt.orders },
      ];

      const personGoals = goalRows.filter((g) => g.user_id === userId);
      const buildCustom = (g: (typeof personGoals)[number]): Def => ({
        goalId: g.id,
        name: g.goal_name,
        dailyTarget: Number(g.daily_target ?? 0),
        perDay: manualByGoal.get(g.id) ?? {},
        perDayTarget: customTargetByGoal.get(g.id) ?? {},
      });
      const childrenByParent = new Map<string, typeof personGoals>();
      for (const g of personGoals) {
        if (!g.parent_goal_id) continue;
        const arr = childrenByParent.get(g.parent_goal_id) ?? [];
        arr.push(g);
        childrenByParent.set(g.parent_goal_id, arr);
      }
      for (const g of personGoals) {
        if (g.parent_goal_id || g.parent_std_metric) continue; // submetas aninham no pai
        const children = childrenByParent.get(g.id) ?? [];
        if (children.length === 0) {
          defs.push(buildCustom(g));
        } else {
          const subDefs = children.map(buildCustom);
          defs.push({
            goalId: g.id,
            name: g.goal_name,
            dailyTarget: subDefs.reduce((s, c) => s + c.dailyTarget, 0),
            perDay: sumPerDay(subDefs.map((c) => c.perDay)),
            perDayTarget: sumPerDay(subDefs.map((c) => c.perDayTarget)),
            subgoals: subDefs,
          });
        }
      }
      // Submetas com meta-mãe PADRÃO aninham sob o std; o std vira a soma delas.
      for (const g of personGoals) {
        if (!g.parent_std_metric) continue;
        const def = defs.find((d) => d.goalId === STD_BY_METRIC[g.parent_std_metric!]);
        if (def) (def.subgoals ??= []).push(buildCustom(g));
      }
      const stdIds = new Set(Object.values(STD_BY_METRIC));
      for (const def of defs) {
        if (stdIds.has(def.goalId) && def.subgoals && def.subgoals.length > 0) {
          def.dailyTarget = def.subgoals.reduce((s, c) => s + c.dailyTarget, 0);
          def.perDay = sumPerDay(def.subgoals.map((c) => c.perDay));
          def.perDayTarget = sumPerDay(def.subgoals.map((c) => c.perDayTarget));
        }
      }
      const visible = defs.filter(
        (d) => !stdIds.has(d.goalId) || d.dailyTarget > 0 || (d.subgoals && d.subgoals.length > 0),
      );

      // Semana: realizado somado nos dias com log; meta = snapshot do dia (ou a
      // meta atual quando o log não capturou) — dias sem log não somam meta.
      const toVM = (d: Def): CheckoutMetricVM => ({
        ...d,
        weekAchieved: loggedDates.reduce((s, day) => s + (d.perDay[day] ?? 0), 0),
        weekTarget: loggedDates.reduce((s, day) => s + (d.perDayTarget[day] ?? d.dailyTarget), 0),
        subgoals: d.subgoals?.map(toVM),
      });

      return {
        userId,
        name: profileById.get(userId)?.full_name ?? profileById.get(userId)?.email ?? 'SDR',
        days,
        metrics: visible.map(toVM),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    scope,
    monthWeeks,
    clientId,
    clientName: client.name,
    currency,
    reviewWeekEnd,
    weekStart,
    weekIndex,
    monthLabel,
    cycleStart: cycle.start as ISODate,
    cycleEnd: cycle.end as ISODate,
    revenueTrend: trendWeeks,
    revenue,
    orders,
    funnels,
    funnelRefs: funnels.map((f) => ({ id: f.pipelineId, name: f.name })),
    newClients,
    checkouts,
    thresholds,
  };
}

export function useWeeklyAccountReview(
  clientId: string | null,
  referenceDate?: ISODate,
  scope: AccountReviewScope = 'weekly',
) {
  // referenceDate permite navegar entre semanas (padrão: hoje).
  const today = referenceDate ?? toISODate(new Date());
  return useQuery({
    // scope entra na chave: Semanal e Mensal agregam o mesmo período de formas
    // diferentes e não podem compartilhar cache.
    queryKey: ['weekly-account', clientId, today, scope],
    enabled: Boolean(clientId),
    // staleTime 0: ao trocar de conta no dropdown, sempre recarrega em segundo
    // plano (mostra o cache na hora e atualiza) — check-outs feitos durante a
    // reunião aparecem ao voltar/mudar de conta, como o "Próximo" da diária.
    staleTime: 0,
    queryFn: () => loadWeeklyAccount(clientId!, today, scope),
  });
}
