import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Client } from '@/contexts/ClientContext';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import { resolveMonthlyRevenueTarget } from '@/lib/monthlyRevenueTarget';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isBefore } from 'date-fns';
import { 
  getBusinessDaysInRange, 
  getBusinessDaysInWeekConstrained, 
  getWeekNumberInMonth,
  getWeeksRemainingInMonth,
  calculateDynamicWeeklyTarget,
  calculateDynamicDailyTarget
} from '@/hooks/useBusinessDays';
import { getClientCycleIso } from '@/lib/clientCycle';

// Timezone-aware "today" helper.
// IMPORTANT: pipedrive_deals.won_date is stored as a UTC date string
// (deal.won_time vem da API do Pipedrive em UTC e é truncada para YYYY-MM-DD).
// Se filtrarmos `won_date = format(now, 'yyyy-MM-dd')` (timezone do navegador),
// um deal fechado entre 21:00-23:59 BRT do dia anterior aparece "no dia errado"
// (já está no dia seguinte em UTC). Para evitar isso, calculamos o range
// [start_utc, end_utc] que cobre o dia local em America/Sao_Paulo.
export const APP_TIMEZONE = 'America/Sao_Paulo';

export function getTodayInTimezone(now: Date, tz: string = APP_TIMEZONE): string {
  // en-CA returns 'YYYY-MM-DD'
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// Returns the precise [startUtc, endUtc) ISO timestamps that bracket the given
// local day in `tz`. Use this for filtering rows by full timestamp columns
// (e.g. won_time TIMESTAMPTZ). Example for BRT (UTC-3):
//   localDate '2026-05-08' -> { startUtc: '2026-05-08T03:00:00.000Z',
//                                endUtc:   '2026-05-09T03:00:00.000Z' }
// The end is exclusive — use with `.gte(start)` + `.lt(end)`.
function getTimezoneOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - date.getTime();
}

export function getBrtDayBoundsAsUtc(
  localDate: string,
  tz: string = APP_TIMEZONE,
): { startUtc: string; endUtc: string } {
  const [y, m, d] = localDate.split('-').map(Number);
  const zonedMidnightToUtc = (dayOffset: number) => {
    const utcGuess = new Date(Date.UTC(y, m - 1, d + dayOffset, 0, 0, 0));
    const firstPass = new Date(utcGuess.getTime() - getTimezoneOffsetMs(utcGuess, tz));
    return new Date(utcGuess.getTime() - getTimezoneOffsetMs(firstPass, tz));
  };
  const startUtc = zonedMidnightToUtc(0).toISOString();
  const endUtc = zonedMidnightToUtc(1).toISOString();
  return { startUtc, endUtc };
}

export interface SalesRep {
  id: string;
  full_name: string | null;
}

export interface TodaySale {
  id: string;
  title: string;
  amount: number;
  organization_name: string | null;
  person_name: string | null;
  won_date: string;
  client_id: string;
  assigned_sales_rep_id: string | null;
  owner_email: string | null;
  pipeline_id: string | null;
  commission_amount: number | null;
  client_name: string;
  pipeline_name: string | null;
}

export interface TodayMeetingRow {
  id: string;
  guest_name: string;
  guest_company: string;
  scheduled_at: string;
  status: string;
  notes: string | null;
  client_id: string;
  scheduled_by_user_id: string;
  performer_user_id: string;
  client_name: string;
  sales_rep_name: string | null;
  booked_by_name: string | null;
}

export interface DashboardData {
  revenueTarget: number;
  revenueActual: number;
  revenueExpected: number;
  ordersActual: number;
  aovTarget: number;
  aovActual: number;
  weeklyRevenueTarget: number;
  weeklyRevenueActual: number;
  weeklyRevenueExpected: number;
  weeklyOrdersActual: number;
  dailyRevenueTarget: number;
  dailyMeetingsTarget: number;
  dailyRevenueActual: number;
  dailyOrdersActual: number;
  dailyMeetingsActual: number;
  weeklyMeetingsActual: number;
  monthlyMeetingsActual: number;
}

interface Priority {
  id: string;
  text: string;
  completed: boolean;
}

interface PlanningSummary {
  revenue_target: number | null;
  aov_target: number | null;
  executive_summary: string | null;
}

export interface ClientDashboardData {
  client: Client;
  data: DashboardData | null;
  planning: PlanningSummary | null;
  priorities: Priority[];
  todaySales: TodaySale[];
  todayMeetings: TodayMeetingRow[];
}

interface DashboardResult {
  clientsData: ClientDashboardData[];
  salesReps: SalesRep[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPriority(value: unknown, index: number): Priority {
  if (typeof value === 'string') {
    return { id: `priority-${index}`, text: value, completed: false };
  }

  if (isRecord(value)) {
    const text = typeof value.text === 'string'
      ? value.text
      : typeof value.title === 'string'
        ? value.title
        : JSON.stringify(value) ?? String(value);
    return {
      id: typeof value.id === 'string' && value.id ? value.id : `priority-${index}`,
      text,
      completed: Boolean(value.completed),
    };
  }

  return {
    id: `priority-${index}`,
    text: JSON.stringify(value) ?? String(value),
    completed: false,
  };
}

async function getUserClients(userId: string, isManager: boolean, isOwner: boolean): Promise<Client[]> {
  if (isManager || isOwner) {
    const { data } = await supabase
      .from('clients')
      .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
      .eq('is_active', true)
      .order('name');
    return data || [];
  } else {
    const { data: assignments } = await supabase
      .from('client_user_assignments')
      .select('client_id')
      .eq('user_id', userId);

    if (!assignments || assignments.length === 0) return [];

    const clientIds = assignments.map(a => a.client_id);
    const { data } = await supabase
      .from('clients')
      .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
      .in('id', clientIds)
      .eq('is_active', true)
      .order('name');
    return data || [];
  }
}

async function fetchDashboardDataForClient(
  client: Client, 
  userId: string, 
  reps: SalesRep[]
): Promise<ClientDashboardData> {
  const now = new Date();
  // Use timezone-aware "today" so deals fechados à noite (BRT) não saiam do dia.
  const today = getTodayInTimezone(now);
  // Ciclo fiscal do cliente (ex.: Harbor 21→20): o "mês" e a chave de meta seguem
  // o ciclo que contém hoje, rotulado pelo mês de FECHAMENTO (igual à tela de
  // métricas). Sem ciclo configurado = mês de calendário.
  const cycle = getClientCycleIso(client.id, today);
  const monthStart = new Date(`${cycle.start}T00:00:00`);
  const monthEnd = new Date(`${cycle.end}T23:59:59`);
  const currentMonth = monthEnd.getMonth() + 1;
  const currentYear = monthEnd.getFullYear();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekStartMon = weekStart;
  const weekEndSun = endOfWeek(now, { weekStartsOn: 1 });
  // Preferido: para queries que filtram por won_time (TIMESTAMPTZ). Janela
  // exata de 24h em BRT (00:00 -> 24:00) convertida para instantes UTC.
  const todayBounds = getBrtDayBoundsAsUtc(today);

  try {
    // Single parallel fetch: all queries at once
    const [
      planningResult,
      userGoalsResult,
      checkinSettingsResult,
      checkinLogsResult,
      pipelinesResult,
      weeklyTargetsResult,
      funnelTargetsResult,
      pipedriveResult,
      todayWonDealsResult,
      todayMeetingsForTableResult,
      weeklyMeetingsResult,
      monthlyMeetingsResult
    ] = await Promise.all([
      supabase
        .from('monthly_planning')
        .select('revenue_target, aov_target, executive_summary')
        .eq('client_id', client.id)
        .eq('year', currentYear)
        .eq('month', currentMonth)
        .maybeSingle(),
      supabase
        .from('user_goals')
        .select('monthly_meetings_target')
        .eq('user_id', userId)
        .eq('client_id', client.id)
        .eq('month', currentMonth)
        .eq('year', currentYear)
        .maybeSingle(),
      supabase
        .from('daily_checkin_settings')
        .select('use_auto_calculated_revenue, use_auto_calculated_meetings, override_daily_revenue, override_daily_meetings')
        .eq('user_id', userId)
        .eq('client_id', client.id)
        .maybeSingle(),
      supabase
        .from('daily_checkin_logs')
        .select('priorities')
        .eq('user_id', userId)
        .eq('client_id', client.id)
        .eq('log_date', today)
        .maybeSingle(),
      supabase
        .from('pipedrive_pipelines')
        .select('pipedrive_id, name')
        .eq('client_id', client.id),
      supabase
        .from('weekly_targets')
        .select('week_number, revenue_target, monthly_planning!inner(client_id, year, month)')
        .eq('monthly_planning.client_id', client.id)
        .eq('monthly_planning.year', currentYear)
        .eq('monthly_planning.month', currentMonth)
        .order('week_number', { ascending: true }),
      // Metas por funil: entram como meta da conta quando o campo único do
      // planejamento está vazio (ver lib/monthlyRevenueTarget).
      supabase
        .from('pipeline_monthly_targets')
        .select('revenue_target')
        .eq('client_id', client.id)
        .eq('year', currentYear)
        .eq('month', currentMonth),
      scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('amount, won_date, won_time')
        .eq('client_id', client.id)
        .eq('status', 'won')
        .gte('won_date', format(monthStart, 'yyyy-MM-dd'))
        .lte('won_date', format(monthEnd, 'yyyy-MM-dd')), client.pipedrive_pipeline_id)
        .limit(2000),
      scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('id, title, amount, organization_name, person_name, won_date, won_time, client_id, assigned_sales_rep_id, owner_email, pipeline_id, commission_amount')
        .eq('client_id', client.id)
        .eq('status', 'won')
        .gte('won_time', todayBounds.startUtc)
        .lt('won_time', todayBounds.endUtc), client.pipedrive_pipeline_id)
        .order('amount', { ascending: false }),
      supabase
        .from('meetings')
        .select(`
          id,
          guest_name,
          guest_company,
          scheduled_at,
          status,
          notes,
          client_id,
          scheduled_by_user_id,
          performer_user_id
        `)
        .eq('client_id', client.id)
        .gte('scheduled_at', `${today}T00:00:00`)
        .lte('scheduled_at', `${today}T23:59:59`)
        .order('scheduled_at', { ascending: true }),
      supabase
        .from('meetings')
        .select('id', { count: 'estimated', head: true })
        .eq('client_id', client.id)
        .eq('status', 'completed')
        .gte('scheduled_at', `${format(weekStartMon, 'yyyy-MM-dd')}T00:00:00`)
        .lte('scheduled_at', `${format(weekEndSun, 'yyyy-MM-dd')}T23:59:59`),
      supabase
        .from('meetings')
        .select('id', { count: 'estimated', head: true })
        .eq('client_id', client.id)
        .eq('status', 'completed')
        .gte('scheduled_at', `${format(monthStart, 'yyyy-MM-dd')}T00:00:00`)
        .lte('scheduled_at', `${format(monthEnd, 'yyyy-MM-dd')}T23:59:59`)
    ]);

    const planningData = planningResult.data;
    // Meta da conta: campo único do planejamento; vazio, soma dos funis.
    const monthlyRevenueTarget = resolveMonthlyRevenueTarget(
      planningData?.revenue_target,
      (funnelTargetsResult.data ?? []).map((t) => t.revenue_target),
    );
    const userGoalsData = userGoalsResult.data;
    const checkinSettings = checkinSettingsResult.data;
    const dailyMeetingsActual = todayMeetingsForTableResult.data?.length || 0;
    const pipelines = pipelinesResult.data;
    const weeklyTargets = weeklyTargetsResult.data || [];

    // Calculate business day metrics
    const currentWeekStart = startOfWeek(now, { weekStartsOn: 1 });
    const currentWeekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const currentWeekNumber = getWeekNumberInMonth(now, monthStart);
    
    const businessDaysInMonth = getBusinessDaysInRange(monthStart, monthEnd);
    const businessDaysPassedInMonth = getBusinessDaysInRange(monthStart, now);
    
    const businessDaysInCurrentWeek = getBusinessDaysInWeekConstrained(
      currentWeekStart, currentWeekEnd, monthStart, monthEnd
    );
    const businessDaysPassedInCurrentWeek = getBusinessDaysInRange(
      isBefore(currentWeekStart, monthStart) ? monthStart : currentWeekStart, 
      now
    );
    const businessDaysRemainingInCurrentWeek = Math.max(0, businessDaysInCurrentWeek - businessDaysPassedInCurrentWeek);
    
    const currentWeekProgress = businessDaysInCurrentWeek > 0 
      ? businessDaysPassedInCurrentWeek / businessDaysInCurrentWeek 
      : 0;

    const currentWeekTarget = weeklyTargets.find(wt => wt.week_number === currentWeekNumber);

    const dayOfMonth = now.getDate();
    const daysInMonth = monthEnd.getDate();
    const monthProgress = businessDaysInMonth > 0 ? businessDaysPassedInMonth / businessDaysInMonth : dayOfMonth / daysInMonth;
    
    const revenueExpected = businessDaysInMonth > 0
      ? monthlyRevenueTarget / businessDaysInMonth * businessDaysPassedInMonth
      : monthlyRevenueTarget * monthProgress;

    const weeksRemainingInMonth = getWeeksRemainingInMonth(now, monthEnd);

    const weeklyRevenueBaseTarget = businessDaysInMonth > 0
      ? (monthlyRevenueTarget / businessDaysInMonth) * businessDaysInCurrentWeek
      : 0;

    const dailyRevenueBaseTarget = businessDaysInCurrentWeek > 0
      ? weeklyRevenueBaseTarget / businessDaysInCurrentWeek
      : 0;

    const staticWeeklyRevenueTarget = Number(currentWeekTarget?.revenue_target) || 0;

    const effectiveWeeklyRevenueBase = staticWeeklyRevenueTarget > 0
      ? staticWeeklyRevenueTarget
      : weeklyRevenueBaseTarget;

    const weeklyRevenueExpected = effectiveWeeklyRevenueBase * currentWeekProgress;

    // Compute actuals from direct DB query (fast, no Edge Function blocking)
    const deals = pipedriveResult.data || [];
    const revenueActual = deals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const ordersActual = deals.length;

    const weekStartStr = format(weekStart, 'yyyy-MM-dd');
    const weekDeals = deals.filter((d) => d.won_date >= weekStartStr && d.won_date <= today);
    const weeklyRevenueActual = weekDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const weeklyOrdersActual = weekDeals.length;

    // Daily cards must use the exact same rows as the "Vendas de Hoje" table.
    const todayDealsForActuals = todayWonDealsResult.data || [];
    const dailyRevenueActual = todayDealsForActuals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const dailyOrdersActual = todayDealsForActuals.length;

    // Sync is now handled centrally by a pg_cron job calling pipedrive-fetch-won-deals
    // with { syncAll: true } every 30 minutes. Dashboard reads only from DB.

    const aovActual = ordersActual > 0 ? revenueActual / ordersActual : 0;

    // Calculate dynamic weekly targets with floor protection
    const dynamicWeeklyRevenueTarget = calculateDynamicWeeklyTarget(
      monthlyRevenueTarget,
      revenueActual,
      weeksRemainingInMonth,
      effectiveWeeklyRevenueBase
    );

    // Calculate dynamic daily targets with floor protection
    const dynamicDailyRevenueTarget = calculateDynamicDailyTarget(
      dynamicWeeklyRevenueTarget,
      weeklyRevenueActual,
      businessDaysRemainingInCurrentWeek,
      dailyRevenueBaseTarget
    );

    // Apply checkin settings overrides if configured
    const dailyRevenueTarget = checkinSettings?.use_auto_calculated_revenue !== false
      ? dynamicDailyRevenueTarget
      : (checkinSettings?.override_daily_revenue || 0);
    const dailyMeetingsTarget = checkinSettings?.use_auto_calculated_meetings !== false
      ? Math.ceil((userGoalsData?.monthly_meetings_target || 0) / businessDaysInMonth)
      : (checkinSettings?.override_daily_meetings || 0);

    // Process check-in priorities
    const rawPriorities = checkinLogsResult.data?.priorities;
    const priorities = Array.isArray(rawPriorities) ? rawPriorities.map(toPriority) : [];

    // Process today's sales
    const todaySales: TodaySale[] = (todayWonDealsResult.data || []).map(d => ({
      ...d,
      client_name: client.name,
      pipeline_name: pipelines?.find(p => p.pipedrive_id === d.pipeline_id)?.name || null,
    }));

    // Map user names to meetings.
    // scheduled_by_user_id = quem MARCOU; performer_user_id = quem FAZ a reunião
    // (migrations 20260415115720 + 20260415180000, mesma leitura de
    // useCommissionData e da página Reuniões). Estava invertido aqui, então a
    // Dashboard mostrava as duas pessoas trocadas em relação a /meetings.
    const todayMeetings: TodayMeetingRow[] = (todayMeetingsForTableResult.data || []).map(m => ({
      ...m,
      client_name: client.name,
      booked_by_name: reps.find(sr => sr.id === m.scheduled_by_user_id)?.full_name || null,
      sales_rep_name: reps.find(sr => sr.id === m.performer_user_id)?.full_name || null,
    }));

    return {
      client,
      data: {
        revenueTarget: monthlyRevenueTarget,
        revenueActual,
        revenueExpected,
        ordersActual,
        aovTarget: planningData?.aov_target || 0,
        aovActual,
        weeklyRevenueTarget: dynamicWeeklyRevenueTarget,
        weeklyRevenueActual,
        weeklyRevenueExpected,
        weeklyOrdersActual,
        dailyRevenueTarget,
        dailyMeetingsTarget,
        dailyRevenueActual,
        dailyOrdersActual,
        dailyMeetingsActual,
        weeklyMeetingsActual: weeklyMeetingsResult.count ?? 0,
        monthlyMeetingsActual: monthlyMeetingsResult.count ?? 0,
      },
      planning: planningData,
      priorities,
      todaySales,
      todayMeetings,
    };
  } catch (error) {
    console.error('Error fetching dashboard data for client:', client.name, error);
    return { client, data: null, planning: null, priorities: [], todaySales: [], todayMeetings: [] };
  }
}

async function fetchDashboardData(
  userId: string,
  isManager: boolean,
  isOwner: boolean
): Promise<DashboardResult> {
  // Fetch profiles and clients in parallel
  const [repsResult, userClients] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('is_approved', true)
      .order('full_name'),
    getUserClients(userId, isManager, isOwner)
  ]);

  const salesReps = repsResult.data || [];

  if (userClients.length === 0) {
    return { clientsData: [], salesReps };
  }

  // Process ALL clients in parallel (each client's internal queries are already parallelized).
  // Removed sequential batching which was the main bottleneck on dashboard load.
  const settled = await Promise.allSettled(
    userClients.map(client => fetchDashboardDataForClient(client, userId, salesReps))
  );
  const clientsData: ClientDashboardData[] = settled.map((result, idx) => {
    if (result.status === 'fulfilled') return result.value;
    console.warn('Dashboard client fetch failed:', result.reason);
    return { client: userClients[idx], data: null, planning: null, priorities: [], todaySales: [], todayMeetings: [] } as ClientDashboardData;
  });

  return { clientsData, salesReps };
}

export function useDashboardData(
  userId: string | undefined,
  isManager: boolean,
  isOwner: boolean
) {
  return useQuery({
    queryKey: ['dashboard-data', userId, isManager, isOwner, getTodayInTimezone(new Date())],
    queryFn: () => fetchDashboardData(userId!, isManager, isOwner),
    enabled: !!userId,
    staleTime: 2 * 60 * 1000, // 2 min — alinhado ao cron de sync e botão "Atualizar"
    gcTime: 30 * 60 * 1000,   // 30 minutes - cache lifetime
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 1,
  });
}

export function useInvalidateDashboard() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['dashboard-data'] });
}
