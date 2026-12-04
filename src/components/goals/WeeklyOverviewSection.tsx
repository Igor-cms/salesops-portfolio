import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar, Target, UserCheck, DollarSign, Star, Info, ListChecks, Check, AlertTriangle } from 'lucide-react';
import ProgressBar from '@/components/dashboard/ProgressBar';
import { supabase } from '@/integrations/supabase/client';
import { parseJsonField } from '@/lib/parseJsonField';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useClient } from '@/contexts/ClientContext';
import { getBusinessDaysInRange } from '@/hooks/useBusinessDays';
import { usePauseDates } from '@/hooks/usePauseDates';
import { MetricExplanationDialog, type MetricDetailItem } from './MetricExplanationDialog';

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
}

interface WeeklyOverviewSectionProps {
  currentUserId: string;
}

type Period = 'week' | 'month';

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

interface CardData {
  key: string;
  title: string;
  icon: React.ReactNode;
  actual: number;
  target: number | null;
  formattedActual?: string;
  formattedTarget?: string;
  description: string;
  subtitle?: string;
  subInfo?: { label: string; value: string | number }[];
  // Detail loader: returns the actual records that compose the number
  loadDetails?: () => Promise<MetricDetailItem[]>;
}

export function WeeklyOverviewSection({ currentUserId }: WeeklyOverviewSectionProps) {
  const { selectedClient, clients } = useClient();
  const [selectedUserId, setSelectedUserId] = useState(currentUserId);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [period, setPeriod] = useState<Period>('week');
  const [cards, setCards] = useState<CardData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialogKey, setOpenDialogKey] = useState<string | null>(null);
  const [detailItems, setDetailItems] = useState<MetricDetailItem[]>([]);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [isSalesRep, setIsSalesRep] = useState(false);
  const [devTasks, setDevTasks] = useState<Array<{ title: string; firstDate: string; done: boolean }>>([]);

  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  const isWeek = period === 'week';
  const rangeStart = isWeek ? weekStart : monthStart;
  const rangeEnd = isWeek ? weekEnd : monthEnd;
  const rangeStartStr = format(rangeStart, 'yyyy-MM-dd');
  const rangeEndStr = format(rangeEnd, 'yyyy-MM-dd');
  // Holidays ("Datas de Pausa") within the visible period. Used to discount
  // business days from auto-calculated targets and to show a warning banner.
  const { pauseDates, pauseDateSet } = usePauseDates(rangeStart, rangeEnd);

  // The rate base (month) stays NOMINAL so the daily rate is unchanged; only the
  // period multiplier is net of holidays. This shrinks the goal proportionally in
  // the period where the holiday falls, without inflating the other periods.
  const businessDaysInMonth = useMemo(() => getBusinessDaysInRange(monthStart, monthEnd), [monthStart, monthEnd]);
  const businessDaysInPeriod = useMemo(
    () => getBusinessDaysInRange(rangeStart, rangeEnd, pauseDateSet),
    [rangeStart, rangeEnd, pauseDateSet]
  );

  // Only holidays landing on a weekday actually reduce working days / the goal.
  const effectivePauseDates = useMemo(
    () =>
      pauseDates.filter((p) => {
        const dow = new Date(p.pause_date + 'T12:00:00').getDay();
        return dow !== 0 && dow !== 6;
      }),
    [pauseDates]
  );
  const holidayCount = effectivePauseDates.length;
  const holidayTooltip = effectivePauseDates
    .map(
      (p) =>
        `${format(new Date(p.pause_date + 'T12:00:00'), 'dd/MM')}${p.reason ? ` – ${p.reason}` : ''}`
    )
    .join('\n');

  // The cards are scoped to the SELECTED USER's assigned clients (ignoring the
  // global client filter). This avoids confusion where the global filter is set
  // to a client the selected rep doesn't work in, causing all cards to read empty.
  // Falls back to all visible clients only when the user has no assignments.
  const [effectiveClientLabel, setEffectiveClientLabel] = useState<string>('Todos os clientes');

  useEffect(() => {
    (async () => {
      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in('role', ['sales_rep', 'developer']);
      const allowedIds = Array.from(new Set((roleRows || []).map(r => r.user_id)));
      if (allowedIds.length === 0) {
        setProfiles([]);
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', allowedIds)
        .eq('is_active', 'true')
        .eq('is_approved', true)
        .order('full_name');
      setProfiles(data || []);
    })();
  }, []);

  useEffect(() => {
    setSelectedUserId(currentUserId);
  }, [currentUserId]);

  useEffect(() => {
    if (!selectedUserId) return;

    const fetchData = async () => {
      setIsLoading(true);

      const periodStartIso = rangeStart.toISOString();
      const periodEndIso = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate(), 23, 59, 59).toISOString();

      // Detect if selected user is a Developer or Sales Rep — they get different views
      const { data: rolesRows } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', selectedUserId);
      const userIsDeveloper = (rolesRows || []).some(r => r.role === 'developer');
      const userIsSalesRep = (rolesRows || []).some(r => r.role === 'sales_rep');
      setIsDeveloper(userIsDeveloper);
      setIsSalesRep(userIsSalesRep);

      // Discover which clients the SELECTED USER works in (their assignments) so the
      // Visão por Período always reflects their data, regardless of the global client filter.
      const { data: assignmentsData } = await supabase
        .from('client_user_assignments')
        .select('client_id')
        .eq('user_id', selectedUserId);
      const userAssignedClientIds = (assignmentsData || []).map(a => a.client_id);
      let clientIds: string[];
      let resolvedClientLabel: string;
      if (userAssignedClientIds.length > 0) {
        clientIds = userAssignedClientIds;
        const names = clients
          .filter(c => userAssignedClientIds.includes(c.id))
          .map(c => c.name);
        resolvedClientLabel = names.length === 0
          ? 'Clientes do usuário'
          : names.length <= 3
            ? names.join(', ')
            : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
      } else {
        clientIds = clients.map(c => c.id);
        resolvedClientLabel = 'Todos os clientes';
      }
      setEffectiveClientLabel(resolvedClientLabel);

      // Réplica completa: o espelho local tem TODOS os pipelines da conta.
      // Restringe deals ao pipeline configurado de cada cliente (quando houver).
      const pipelineByClient = new Map(clients.map(c => [c.id, c.pipedrive_pipeline_id]));
      const dealInScope = (d: { client_id: string; pipeline_id: string | null }) => {
        const pid = pipelineByClient.get(d.client_id);
        return !pid || d.pipeline_id === pid;
      };

      if (userIsDeveloper) {
        const fmtDate = (d: string | Date) => format(new Date(d), "dd/MM/yyyy", { locale: ptBR });

        const { data: logsData } = await supabase
          .from('daily_checkin_logs')
          .select('log_date, priorities, checkout_custom_goals_achieved')
          .eq('user_id', selectedUserId)
          .gte('log_date', rangeStartStr)
          .lte('log_date', rangeEndStr)
          .order('log_date', { ascending: true });

        // Deduplicate tasks by normalized title. Keep earliest date.
        // If marked 'done' in ANY checkout of the period, mark done.
        const taskMap = new Map<string, { title: string; firstDate: string; done: boolean; order: number }>();

        for (const log of logsData || []) {
          const priorities = parseJsonField(log.priorities);
          const achieved = parseJsonField(log.checkout_custom_goals_achieved);
          const statusMap = new Map<string, string>();
          for (const a of achieved) {
            const item = asRecord(a);
            if (
              item?.id &&
              (typeof item.id === 'string' || typeof item.id === 'number') &&
              typeof item.status === 'string'
            ) {
              statusMap.set(String(item.id), item.status);
            }
          }

          if (Array.isArray(priorities)) {
            priorities.forEach((priority, idx) => {
              const p = asRecord(priority);
              if (!p || typeof p.title !== 'string') return;
              const key = p.title.trim().toLowerCase();
              if (!key) return;
              const st = statusMap.get(String(p.id));
              const isDone = st === 'done';
              const existing = taskMap.get(key);
              if (!existing) {
                taskMap.set(key, { title: p.title, firstDate: log.log_date, done: isDone, order: idx });
              } else {
                // Logs iterate by ascending date, so the most recent day wins the order.
                existing.order = idx;
                if (isDone && !existing.done) existing.done = true;
              }
            });
          }

          // Extra checkout-only tasks (added at checkout) sort after proposed ones.
          achieved.forEach((value, idx) => {
            const a = asRecord(value);
            if (a?.is_extra === true && typeof a.title === 'string') {
              const key = a.title.trim().toLowerCase();
              if (!key) return;
              const isDone = a.status === 'done';
              const existing = taskMap.get(key);
              if (!existing) {
                taskMap.set(key, { title: a.title, firstDate: log.log_date, done: isDone, order: 1000 + idx });
              } else {
                existing.order = 1000 + idx;
                if (isDone && !existing.done) existing.done = true;
              }
            }
          });
        }

        const tasksList = Array.from(taskMap.values())
          .sort((a, b) => a.order - b.order || a.firstDate.localeCompare(b.firstDate));
        setDevTasks(tasksList);
        setCards([]);
        setIsLoading(false);
        return;
      }

      setDevTasks([]);

      // 1. user_goals for selected period
      const { data: userGoalsData } = await supabase
        .from('user_goals')
        .select('*')
        .eq('user_id', selectedUserId)
        .eq('year', now.getFullYear())
        .eq('month', now.getMonth() + 1)
        .in('client_id', clientIds);

      const targets = (userGoalsData || []).reduce(
        (acc, g) => {
          acc.meetings += isWeek ? (g.weekly_meetings_target || 0) : (g.monthly_meetings_target || 0);
          acc.revenue += isWeek ? Number(g.weekly_revenue_target || 0) : Number(g.monthly_revenue_target || 0);
          return acc;
        },
        { meetings: 0, revenue: 0 }
      );

      // 2. Profile email (for pipedrive deals)
      const { data: profile } = await supabase
        .from('profiles')
        .select('email')
        .eq('id', selectedUserId)
        .single();

      // 3. Parallel queries
      // "Reuniões Marcadas" = quantas reuniões o usuário criou/marcou no período
      // (independente de quem vai realizar a reunião ou de quando ela ocorre).
      // Filtro: scheduled_by_user_id = usuário selecionado, created_at dentro do período.
      const bookedQuery = supabase
        .from('meetings')
        .select('id, status, guest_company')
        .eq('scheduled_by_user_id', selectedUserId)
        .in('client_id', clientIds)
        .gte('created_at', periodStartIso)
        .lte('created_at', periodEndIso);

      const [bookedRes, doneRes, meetingsDoneRes, dealsRes, customGoalsRes, logsRes, hasAnyDealRes] = await Promise.all([
        bookedQuery,
        // Reuniões Realizadas: marcadas pelo usuário + status completed, por scheduled_at no período
        supabase
          .from('meetings')
          .select('id', { count: 'exact', head: true })
          .eq('scheduled_by_user_id', selectedUserId)
          .eq('status', 'completed')
          .in('client_id', clientIds)
          .gte('scheduled_at', periodStartIso)
          .lte('scheduled_at', periodEndIso),
        // Reuniões Feitas: usuário como VENDEDOR (performer_user_id) + status "Realizada"
        // (completed), contadas pela data da reunião (scheduled_at) dentro do período.
        // Substitui a antiga meta manual "Reuniões Feitas" do check-out.
        supabase
          .from('meetings')
          .select('id', { count: 'exact', head: true })
          .eq('performer_user_id', selectedUserId)
          .eq('status', 'completed')
          .in('client_id', clientIds)
          .gte('scheduled_at', periodStartIso)
          .lte('scheduled_at', periodEndIso),
        // Pipedrive deals (won)
        profile?.email
          ? supabase
              .from('pipedrive_deals')
              .select('amount, currency, pipeline_id, client_id')
              .eq('owner_email', profile.email)
              .eq('status', 'won')
              .in('client_id', clientIds)
              .gte('won_date', rangeStartStr)
              .lte('won_date', rangeEndStr)
          : Promise.resolve({ data: [] }),
        // Custom goals
        supabase
          .from('daily_checkin_goals')
          .select('id, goal_name, monthly_target, daily_target, is_auto_calculated')
          .eq('user_id', selectedUserId)
          .in('client_id', clientIds)
          .eq('is_active', true)
          .is('deleted_at', null),
        // Checkout logs for custom goals achieved + core check-in fields
        supabase
          .from('daily_checkin_logs')
          .select('checkout_custom_goals_achieved, log_date, checkout_orders_achieved, checkout_revenue_achieved, daily_orders_target, daily_revenue_target')
          .eq('user_id', selectedUserId)
          .in('client_id', clientIds)
          .gte('log_date', rangeStartStr)
          .lte('log_date', rangeEndStr),
        // Has the Sales Rep EVER won any deal in Pipedrive? Signal for showing Revenue card.
        // For non-Sales-Rep we always show Revenue, so skip the query.
        userIsSalesRep && profile?.email
          ? supabase
              .from('pipedrive_deals')
              .select('id', { count: 'exact', head: true })
              .eq('owner_email', profile.email)
              .eq('status', 'won')
          : Promise.resolve({ count: 0 }),
      ]);

      const booked = bookedRes.data || [];
      const bookedTotal = booked.length;
      const bookedCompanies = new Set(booked.map(m => m.guest_company?.trim().toLowerCase()).filter(Boolean)).size;
      const bookedCompleted = booked.filter(m => m.status === 'completed').length;
      const bookedNoShow = booked.filter(m => m.status === 'no_show').length;

      const completedMeetings = doneRes.count ?? 0;
      // "Reuniões Feitas" = reuniões realizadas em que o usuário é o vendedor (performer).
      const meetingsDoneAsSeller = meetingsDoneRes.count ?? 0;

      const deals = (dealsRes.data || []).filter(dealInScope);

      const revenueActual = deals.reduce((s, d) => s + Number(d.amount || 0), 0);
      const currency = deals[0]?.currency || selectedClient?.currency || 'BRL';
      const fmtCurrency = (n: number) =>
        new Intl.NumberFormat('pt-BR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);

      // Custom goals
      const goals = customGoalsRes.data || [];
      const logs = logsRes.data || [];
      const customGoalAchievedMap = new Map<string, number>();
      // For Sales Reps we also build a map of every distinct goal that appears in the
      // check-out logs (regardless of whether it's still registered in daily_checkin_goals).
      // This way the cards mirror exactly what the rep sees on their check-in/check-out screen.
      const logBasedGoals = new Map<string, { title: string; achieved: number; targetSum: number; goalType: string }>();
      for (const log of logs) {
        const achieved = parseJsonField(log.checkout_custom_goals_achieved);
        for (const value of achieved) {
          const item = asRecord(value);
          if (
            !item ||
            !item.id ||
            (typeof item.id !== 'string' && typeof item.id !== 'number') ||
            typeof item.achieved !== 'number'
          ) continue;
          // Developer task entries use a 'status' field instead of goal_name — skip them
          if ('status' in item && !item.goal_name) continue;
          const goalId = String(item.id);
          customGoalAchievedMap.set(goalId, (customGoalAchievedMap.get(goalId) || 0) + item.achieved);
          const existing = logBasedGoals.get(goalId);
          if (existing) {
            existing.achieved += Number(item.achieved || 0);
            existing.targetSum += Number(item.daily_target || 0);
          } else {
            logBasedGoals.set(goalId, {
              title: String(item.goal_name || item.title || 'Sem nome'),
              achieved: Number(item.achieved || 0),
              targetSum: Number(item.daily_target || 0),
              goalType: String(item.goal_type || 'number'),
            });
          }
        }
      }

      const fmtDate = (d: string | Date) => format(new Date(d), "dd/MM/yyyy", { locale: ptBR });
      const fmtDateTime = (d: string | Date) => format(new Date(d), "dd/MM/yyyy HH:mm", { locale: ptBR });

      // For Sales Reps: only show the Revenue card if the rep has ever won a deal
      // in Pipedrive (i.e., they're actually a closer, not a BDR). Goal naming was
      // too unreliable as a signal — Demo Person/Casey/Jordan don't have keywords like
      // "venda" in their goal names yet they do close deals.
      const showRevenueCard = !userIsSalesRep || (hasAnyDealRes?.count || 0) > 0;

      // Aggregate core check-in fields from daily_checkin_logs (Sales Rep only).
      // "Leads Validados" = sum of checkout_orders_achieved (legacy column name)
      // "Atividades" = sum of checkout_revenue_achieved (legacy column name)
      // Targets are summed across the daily logs in the period.
      let coreOrdersAchieved = 0;
      let coreActivitiesAchieved = 0;
      let coreOrdersTarget = 0;
      let coreActivitiesTarget = 0;
      if (userIsSalesRep) {
        for (const log of logs) {
          coreOrdersAchieved += Number(log.checkout_orders_achieved || 0);
          coreActivitiesAchieved += Number(log.checkout_revenue_achieved || 0);
          coreOrdersTarget += Number(log.daily_orders_target || 0);
          coreActivitiesTarget += Number(log.daily_revenue_target || 0);
        }
      }
      const showLeadsValidadosCard = userIsSalesRep && coreOrdersAchieved > 0;
      const showAtividadesCard = userIsSalesRep && coreActivitiesAchieved > 0;

      // Standard "Reuniões Marcadas" target for Sales Reps: 10 per week, scaled
      // proportionally for month view by business days (2 meetings/day).
      // Example: week = 10 (5 business days × 2); May 2026 month = ~42 (21 × 2).
      // Used as fallback when the rep has no explicit target in user_goals.
      const SALES_REP_MEETINGS_PER_WEEK = 10;
      const salesRepDefaultMeetingsTarget = userIsSalesRep
        ? Math.round((SALES_REP_MEETINGS_PER_WEEK / 5) * businessDaysInPeriod)
        : null;

      const newCards: CardData[] = [
        {
          key: 'booked',
          title: 'Reuniões Marcadas',
          icon: <Target className="h-3 w-3" />,
          actual: bookedTotal,
          target: targets.meetings > 0
            ? targets.meetings
            : salesRepDefaultMeetingsTarget,
          description: userIsSalesRep
            ? `Reuniões marcadas (criadas) por você no período, independente de quem realiza ou quando ocorrem. Meta padrão Sales Rep: ${SALES_REP_MEETINGS_PER_WEEK}/semana (escalada por dias úteis no mês).`
            : 'Reuniões marcadas (criadas) por você no período.',
          subInfo: [
            { label: 'Empresas', value: bookedCompanies },
            { label: 'Realizadas', value: bookedCompleted },
            { label: 'No Show', value: bookedNoShow },
          ],
          loadDetails: async () => {
            const baseSelect = 'id, guest_name, guest_company, guest_email, scheduled_at, status, created_at';
            const { data } = await supabase
              .from('meetings')
              .select(baseSelect)
              .eq('scheduled_by_user_id', selectedUserId)
              .in('client_id', clientIds)
              .gte('created_at', periodStartIso)
              .lte('created_at', periodEndIso)
              .order('created_at', { ascending: false });
            return (data || []).map(m => ({
              primary: m.guest_company || m.guest_name || m.guest_email,
              secondary: `${m.guest_name}${m.guest_email ? ` · ${m.guest_email}` : ''}`,
              tertiary: `Marcada em ${fmtDateTime(m.created_at)} · Reunião em ${fmtDateTime(m.scheduled_at)} · ${m.status}`,
            }));
          },
        },
        {
          key: 'done',
          title: 'Reuniões Realizadas',
          subtitle: 'Reuniões marcadas pelo usuário selecionado e concluídas como realizadas no período.',
          icon: <UserCheck className="h-3 w-3" />,
          actual: completedMeetings,
          target: null,
          description: 'Reuniões marcadas pelo usuário selecionado e concluídas como realizadas no período.',
          loadDetails: async () => {
            const { data } = await supabase
              .from('meetings')
              .select('id, guest_name, guest_company, guest_email, scheduled_at')
              .eq('scheduled_by_user_id', selectedUserId)
              .eq('status', 'completed')
              .in('client_id', clientIds)
              .gte('scheduled_at', periodStartIso)
              .lte('scheduled_at', periodEndIso)
              .order('scheduled_at', { ascending: false });
            return (data || []).map(m => ({
              primary: m.guest_company || m.guest_name || m.guest_email,
              secondary: `${m.guest_name}${m.guest_email ? ` · ${m.guest_email}` : ''}`,
              tertiary: `Realizada em ${fmtDateTime(m.scheduled_at)}`,
            }));
          },
        },
        // "Reuniões Feitas" só aparece se o vendedor teve ao menos uma reunião
        // realizada no período — sem reuniões feitas, o card é omitido.
        ...(meetingsDoneAsSeller > 0 ? [{
          key: 'meetings-done',
          title: 'Reuniões Feitas',
          subtitle: 'Reuniões em que o usuário é o vendedor e que foram realizadas no período.',
          icon: <UserCheck className="h-3 w-3" />,
          actual: meetingsDoneAsSeller,
          target: null,
          description: 'Reuniões em que o usuário selecionado é o vendedor (performer) e que estão com status "Realizada", contadas pela data da reunião (scheduled_at) dentro do período. Calculado automaticamente a partir dos registros reais de reuniões — não depende de declaração manual no check-out.',
          loadDetails: async () => {
            const { data } = await supabase
              .from('meetings')
              .select('id, guest_name, guest_company, guest_email, scheduled_at')
              .eq('performer_user_id', selectedUserId)
              .eq('status', 'completed')
              .in('client_id', clientIds)
              .gte('scheduled_at', periodStartIso)
              .lte('scheduled_at', periodEndIso)
              .order('scheduled_at', { ascending: false });
            return (data || []).map(m => ({
              primary: m.guest_company || m.guest_name || m.guest_email,
              secondary: `${m.guest_name}${m.guest_email ? ` · ${m.guest_email}` : ''}`,
              tertiary: `Realizada em ${fmtDateTime(m.scheduled_at)}`,
            }));
          },
        }] : []),
        ...(showLeadsValidadosCard ? [{
          key: 'leads-validados',
          title: 'Leads Validados',
          icon: <ListChecks className="h-3 w-3" />,
          actual: coreOrdersAchieved,
          target: coreOrdersTarget > 0 ? coreOrdersTarget : null,
          description: 'Soma de "Leads Validados" reportados pelo Sales Rep nos check-outs do período.',
          loadDetails: async () => {
            return logs
              .filter(l => Number(l.checkout_orders_achieved || 0) > 0)
              .sort((a, b) => (a.log_date < b.log_date ? 1 : -1))
              .map(l => ({
                primary: `${l.checkout_orders_achieved} leads validados`,
                secondary: `Meta do dia: ${l.daily_orders_target || 0}`,
                tertiary: `Reportado em ${fmtDate(l.log_date)}`,
              }));
          },
        }] : []),
        ...(showAtividadesCard ? [{
          key: 'atividades',
          title: 'Atividades',
          icon: <Star className="h-3 w-3" />,
          actual: coreActivitiesAchieved,
          target: coreActivitiesTarget > 0 ? coreActivitiesTarget : null,
          description: 'Soma de "Atividades" reportadas pelo Sales Rep nos check-outs do período.',
          loadDetails: async () => {
            return logs
              .filter(l => Number(l.checkout_revenue_achieved || 0) > 0)
              .sort((a, b) => (a.log_date < b.log_date ? 1 : -1))
              .map(l => ({
                primary: `${l.checkout_revenue_achieved} atividades`,
                secondary: `Meta do dia: ${l.daily_revenue_target || 0}`,
                tertiary: `Reportado em ${fmtDate(l.log_date)}`,
              }));
          },
        }] : []),
        ...(showRevenueCard ? [{
          key: 'revenue',
          title: 'Receita',
          icon: <DollarSign className="h-3 w-3" />,
          actual: revenueActual,
          target: targets.revenue > 0 ? targets.revenue : null,
          formattedActual: fmtCurrency(revenueActual),
          formattedTarget: targets.revenue > 0 ? fmtCurrency(targets.revenue) : '—',
          description: 'Soma do valor dos negócios ganhos no Pipedrive em que você é o owner.',
          loadDetails: async () => {
            if (!profile?.email) return [];
            const { data } = await supabase
              .from('pipedrive_deals')
              .select('id, title, amount, currency, won_date, organization_name, pipeline_id, client_id')
              .eq('owner_email', profile.email)
              .eq('status', 'won')
              .in('client_id', clientIds)
              .gte('won_date', rangeStartStr)
              .lte('won_date', rangeEndStr)
              .order('amount', { ascending: false });
            return (data || []).filter(dealInScope).map(d => ({
              primary: d.title || `Negócio #${d.id}`,
              secondary: d.organization_name || undefined,
              tertiary: `Ganho em ${fmtDate(d.won_date)}`,
              amount: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.currency || currency, maximumFractionDigits: 0 }).format(Number(d.amount || 0)),
            }));
          },
        }] : []),
      ];

      // Custom goals as additional cards.
      // - Sales Rep: source is the check-out log JSON directly, so every metric the rep
      //   sees on their check-in/check-out screen also becomes a card here (matches reality
      //   even when the goal isn't in daily_checkin_goals anymore).
      // - Other roles: source is daily_checkin_goals (manager-curated list), preserving
      //   prior behavior.
      const buildLoadDetails = (goalId: string, goalName: string) => async () => {
        const items: MetricDetailItem[] = [];
        for (const log of logs) {
          const achieved = parseJsonField(log.checkout_custom_goals_achieved);
          for (const it of achieved) {
            const item = asRecord(it);
            if (
              item?.id === goalId &&
              typeof item.achieved === 'number' &&
              item.achieved > 0
            ) {
              items.push({
                primary: `${item.achieved} ${goalName}`,
                secondary: `Reportado em ${fmtDate(log.log_date)}`,
              });
            }
          }
        }
        return items;
      };

      if (userIsSalesRep) {
        for (const [goalId, info] of logBasedGoals) {
          const name = info.title;
          const nameLower = name.toLowerCase();
          if (nameLower.includes('reuniões feitas') || nameLower.includes('reunioes feitas')) continue;
          newCards.push({
            key: `custom-${goalId}`,
            title: name,
            icon: <Star className="h-3 w-3" />,
            actual: info.achieved,
            target: info.targetSum > 0 ? info.targetSum : null,
            description: 'Soma reportada nos check-outs do período (mesma fonte do check-in).',
            loadDetails: buildLoadDetails(goalId, name),
          });
        }
      } else {
        for (const g of goals) {
          const monthlyTarget = Number(g.monthly_target || 0);
          const periodTarget = isWeek
            ? (businessDaysInMonth > 0 ? Math.round((monthlyTarget / businessDaysInMonth) * businessDaysInPeriod) : 0)
            : monthlyTarget;
          const actual = customGoalAchievedMap.get(g.id) || 0;
          if (actual === 0 && periodTarget === 0) continue;
          if (g.goal_name.toLowerCase().includes('reuniões feitas') || g.goal_name.toLowerCase().includes('reunioes feitas')) continue;

          newCards.push({
            key: `custom-${g.id}`,
            title: g.goal_name,
            icon: <Star className="h-3 w-3" />,
            actual,
            target: periodTarget > 0 ? periodTarget : null,
            description: 'Meta customizada. Valores reportados nos check-outs diários do período.',
            loadDetails: buildLoadDetails(g.id, g.goal_name),
          });
        }
      }

      // Keep core cards (booked/done/revenue) always.
      // For Sales Reps: also keep ALL active custom goals (already filtered above),
      // even if zeroed — those are the rep's personalized check-in metrics.
      // For other roles: drop custom cards that have no value and no target.
      const filteredCards = newCards.filter(c => {
        if (!c.key.startsWith('custom-')) return true;
        if (userIsSalesRep) return true;
        return c.actual > 0 || (c.target !== null && c.target > 0);
      });
      setCards(filteredCards);
      setIsLoading(false);
    };

    fetchData();
    // businessDaysInPeriod is a primitive that drops once holidays load, so the
    // cards recompute with the holiday-adjusted targets when pause dates arrive.
  }, [selectedUserId, period, clients.length, profiles.length, businessDaysInPeriod]);

  const periodLabel = isWeek
    ? `${format(weekStart, "dd 'de' MMM", { locale: ptBR })} – ${format(weekEnd, "dd 'de' MMM", { locale: ptBR })}`
    : format(now, "MMMM 'de' yyyy", { locale: ptBR });

  const totalCards = cards.length;
  const gridCols =
    totalCards <= 2
      ? 'sm:grid-cols-2'
      : totalCards === 3
        ? 'sm:grid-cols-2 lg:grid-cols-3'
        : totalCards === 4
          ? 'sm:grid-cols-2 lg:grid-cols-4'
          : 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

  const openCard = cards.find(c => c.key === openDialogKey);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calendar className="h-5 w-5 text-primary" />
              Visão por Período
            </CardTitle>
            <CardDescription>
              {periodLabel} · {effectiveClientLabel}
            </CardDescription>
            {holidayCount > 0 && (
              <div
                title={holidayTooltip}
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {holidayCount} feriado{holidayCount > 1 ? 's' : ''}{' '}
                {isWeek ? 'nesta semana' : 'neste mês'} — meta ajustada
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)}>
              <TabsList className="h-8">
                <TabsTrigger value="week" className="text-xs px-3 h-7">Semana</TabsTrigger>
                <TabsTrigger value="month" className="text-xs px-3 h-7">Mês</TabsTrigger>
              </TabsList>
            </Tabs>
            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Selecionar funcionário" />
              </SelectTrigger>
              <SelectContent>
                {profiles.map(p => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : isDeveloper ? (
          devTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Nenhuma tarefa registrada nos check-ins do período.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                <span>{devTasks.length} {devTasks.length === 1 ? 'tarefa' : 'tarefas'} no período</span>
                <span>
                  {devTasks.filter(t => t.done).length} concluída{devTasks.filter(t => t.done).length === 1 ? '' : 's'} ·{' '}
                  {devTasks.filter(t => !t.done).length} pendente{devTasks.filter(t => !t.done).length === 1 ? '' : 's'}
                </span>
              </div>
              <ul className="divide-y divide-border rounded-lg border bg-muted/20">
                {devTasks.map((t, idx) => (
                  <li key={`${t.firstDate}-${idx}-${t.title}`} className="flex items-start gap-3 p-3">
                    <div
                      className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                        t.done ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/40'
                      }`}
                      aria-label={t.done ? 'Concluída' : 'Pendente'}
                    >
                      {t.done && <Check className="h-3 w-3" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm ${t.done ? 'text-muted-foreground' : 'text-foreground'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Proposta em {format(new Date(t.firstDate + 'T00:00:00'), "dd 'de' MMM", { locale: ptBR })}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )
        ) : cards.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Sem dados para o período selecionado.
          </p>
        ) : (
          <div className={`grid grid-cols-1 ${gridCols} gap-3`}>
            {cards.map(card => {
              const hasTarget = card.target !== null && card.target > 0;
              const pct = hasTarget
                ? Math.min(Math.round((card.actual / (card.target as number)) * 100), 999)
                : null;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={async () => {
                    setOpenDialogKey(card.key);
                    setDetailItems([]);
                    if (card.loadDetails) {
                      setIsLoadingDetails(true);
                      try {
                        const items = await card.loadDetails();
                        setDetailItems(items);
                      } finally {
                        setIsLoadingDetails(false);
                      }
                    }
                  }}
                  className="group relative text-left rounded-xl border border-border bg-muted/20 p-4 flex flex-col gap-3 cursor-pointer hover:bg-muted/40 hover:border-primary/40 hover:shadow-sm transition-all min-h-[170px]"
                >
                  {/* Header: icon + title + info */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary shrink-0">
                        {card.icon}
                      </span>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground truncate">
                        {card.title}
                      </p>
                    </div>
                    <Info className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-primary shrink-0" />
                  </div>

                  {hasTarget ? (
                    <>
                      {/* Metric: actual / target + % */}
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="text-3xl font-bold text-foreground leading-none tracking-tight">
                            {card.formattedActual ?? card.actual}
                          </span>
                          <span className="text-sm font-medium text-muted-foreground leading-none">
                            / {card.formattedTarget ?? card.target}
                          </span>
                        </div>
                        {pct !== null && (
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              pct >= 100
                                ? 'text-success'
                                : pct >= 70
                                  ? 'text-primary'
                                  : pct >= 40
                                    ? 'text-warning'
                                    : 'text-destructive'
                            }`}
                          >
                            {pct}%
                          </span>
                        )}
                      </div>

                      {/* Progress */}
                      <ProgressBar
                        value={card.actual}
                        max={card.target as number}
                        variant="default"
                        size="sm"
                        showPercentage={false}
                      />

                      {/* Footer: sub stats or subtitle (always present, consistent height) */}
                      <div className="mt-auto pt-2 border-t border-border/60 min-h-[28px]">
                        {card.subInfo ? (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            {card.subInfo.map(si => (
                              <span key={si.label} className="whitespace-nowrap">
                                {si.label}:{' '}
                                <strong className="text-foreground font-semibold">{si.value}</strong>
                              </span>
                            ))}
                          </div>
                        ) : card.subtitle ? (
                          <p className="text-[11px] text-muted-foreground/80 leading-snug line-clamp-2">
                            {card.subtitle}
                          </p>
                        ) : (
                          <p className="text-[11px] text-muted-foreground/60">
                            Meta do período
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* No target: center the main number (no bar, no reserved
                          progress space) so the card reads clean and balanced. */}
                      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center pb-1">
                        <span className="text-4xl font-bold text-foreground leading-none tracking-tight tabular-nums">
                          {card.formattedActual ?? card.actual}
                        </span>
                        {card.subtitle && (
                          <p className="text-[11px] text-muted-foreground/80 leading-snug line-clamp-2 max-w-[90%]">
                            {card.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Footer kept only when there are real sub stats. */}
                      {card.subInfo && (
                        <div className="mt-auto pt-2 border-t border-border/60 min-h-[28px]">
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            {card.subInfo.map(si => (
                              <span key={si.label} className="whitespace-nowrap">
                                {si.label}:{' '}
                                <strong className="text-foreground font-semibold">{si.value}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </CardContent>

      {openCard && (
        <MetricExplanationDialog
          open={!!openDialogKey}
          onOpenChange={(o) => !o && setOpenDialogKey(null)}
          title={openCard.title}
          description={openCard.description}
          items={detailItems}
          isLoading={isLoadingDetails}
        />
      )}
    </Card>
  );
}
