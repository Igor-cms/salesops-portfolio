// @ts-nocheck
import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  format, addWeeks, isBefore, isAfter, max, min,
  getMonth, getYear, subMonths, addMonths, addDays, differenceInDays,
} from 'date-fns';
import { getBusinessDaysInRange } from '@/hooks/useBusinessDays';
import { INTERNAL_ACCOUNT_CLIENT_ID } from '@/contexts/ClientContext';

// Réplica completa: o espelho local tem TODOS os pipelines da conta.
// Restringe os deals ao pipeline configurado de cada cliente (quando houver).
async function filterDealsToClientPipelines<T extends { client_id: string; pipeline_id: string | null }>(
  deals: T[],
  clientIds: string[],
): Promise<T[]> {
  if (clientIds.length === 0) return [];

  const { data } = await supabase
    .from('clients')
    .select('id, pipedrive_pipeline_id')
    .in('id', clientIds);
  const pipelineByClient = new Map((data || []).map(c => [c.id, c.pipedrive_pipeline_id]));
  return deals.filter(d => {
    const pid = pipelineByClient.get(d.client_id);
    return !pid || d.pipeline_id === pid;
  });
}

// ─── Cycle date helpers ───────────────────────────────────────────────────────

function getCycleDates(cycleDay: number | null, today: Date) {
  if (!cycleDay) {
    return {
      start: startOfMonth(today),
      end: endOfMonth(today),
      prevStart: startOfMonth(subMonths(today, 1)),
      prevEnd: endOfMonth(subMonths(today, 1)),
    };
  }

  const currentDay = today.getDate();
  let start: Date, end: Date;

  if (currentDay >= cycleDay) {
    start = new Date(today.getFullYear(), today.getMonth(), cycleDay);
    const nextMonth = addMonths(start, 1);
    end = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), cycleDay - 1);
  } else {
    const prev = subMonths(today, 1);
    start = new Date(prev.getFullYear(), prev.getMonth(), cycleDay);
    end = new Date(today.getFullYear(), today.getMonth(), cycleDay - 1);
  }

  // Previous cycle = one month before current cycle
  const prevStart = subMonths(start, 1);
  const prevEnd = addDays(start, -1);

  return { start, end, prevStart, prevEnd };
}

// ─── Week helpers ─────────────────────────────────────────────────────────────

function getCycleWeeks(cycleStart: Date, cycleEnd: Date) {
  const weeks: Array<{ start: Date; end: Date; label: string }> = [];
  let weekStart = startOfWeek(cycleStart, { weekStartsOn: 1 });

  while (!isAfter(weekStart, cycleEnd)) {
    const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });
    const clippedStart = max([weekStart, cycleStart]);
    const clippedEnd = min([weekEnd, cycleEnd]);

    if (!isAfter(clippedStart, cycleEnd)) {
      // Skip leading partial weeks with fewer than 3 business days
      const bizDays = getBusinessDaysInRange(clippedStart, clippedEnd);
      if (weeks.length > 0 || bizDays >= 3) {
        weeks.push({ start: clippedStart, end: clippedEnd, label: `S${weeks.length + 1}` });
      }
    }
    weekStart = addWeeks(weekStart, 1);
  }
  return weeks;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface WeekData {
  label: string;
  start: Date;
  end: Date;
  businessDays: number;
  expected: number;
  realized: number;
  missing: number;
  isPast: boolean;
  isCurrent: boolean;
}

export interface PipelineRow {
  pipelineId: string;
  pipelineName: string;
  prevRealized: number;
  pipelineTarget: number;   // from pipeline_monthly_targets if set, else 0
  hasCustomTarget: boolean; // true if stored in pipeline_monthly_targets
  expectedWeekly: number;
  expectedDaily: number;
  weekData: WeekData[];
  totalRealized: number;
  totalMissing: number;
}

export interface ClientGroup {
  clientId: string;
  displayName: string;
  currency: string;
  cycleStart: Date;
  cycleEnd: Date;
  cycleLabel: string;         // e.g. "01/05 – 31/05" or "21/04 – 20/05"
  accountTarget: number;      // from monthly_planning
  hasPipelineTargets: boolean; // true if any pipeline_monthly_targets exist for this client
  pipelineRows: PipelineRow[];
  totalPrevRealized: number;
  totalRealized: number;
  totalMissing: number;
  remainingBizDays: number;
  newExpectedDaily: number;
  totalBizDays: number;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useRevenueBreakdown() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const today = useMemo(() => new Date(), []);

  const { data: clientsInfo = [] } = useQuery({
    queryKey: ['breakdown-clients-info'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clients')
        .select('id, name, currency')
        .neq('id', INTERNAL_ACCOUNT_CLIENT_ID)
        .order('name');
      if (error) throw error;
      return data || [];
    },
    staleTime: 60 * 60 * 1000,
  });
  const clientIds = useMemo(() => clientsInfo.map(client => client.id), [clientsInfo]);

  // Per-client cycle dates
  const clientCycles = useMemo(() =>
    clientIds.reduce((acc, clientId) => {
      acc[clientId] = getCycleDates(null, today);
      return acc;
    }, {} as Record<string, ReturnType<typeof getCycleDates>>),
  [clientIds, today.toDateString()]);

  // Weeks per client
  const clientWeeks = useMemo(() =>
    clientIds.reduce((acc, clientId) => {
      const { start, end } = clientCycles[clientId];
      acc[clientId] = getCycleWeeks(start, end);
      return acc;
    }, {} as Record<string, ReturnType<typeof getCycleWeeks>>),
  [clientCycles, clientIds]);

  // Shared week count (for header — use max weeks across clients)
  const allWeeks = useMemo(() => {
    const maxWeeks = Math.max(0, ...clientIds.map(id => clientWeeks[id]?.length ?? 0));
    return Array.from({ length: maxWeeks }, (_, i) => `S${i + 1}`);
  }, [clientWeeks, clientIds]);

  // Current month/year for monthly_planning lookup (use today)
  const currentMonth = today.getMonth() + 1;
  const currentYear = today.getFullYear();
  const monthStr = format(today, 'yyyy-MM');

  // Pipelines for all managed clients
  const { data: pipelines, isLoading: pipelinesLoading } = useQuery({
    queryKey: ['breakdown-pipelines', ...clientIds],
    queryFn: async () => {
      const { data } = await supabase
        .from('pipedrive_pipelines')
        .select('id, name, pipedrive_id, client_id')
        .in('client_id', clientIds)
        .eq('active_flag', true)
        .not('name', 'ilike', '[dele]%')
        .order('name');
      return data || [];
    },
    staleTime: 10 * 60 * 1000,
    enabled: clientIds.length > 0,
  });

  // Account-level targets from monthly_planning (total per client)
  const { data: monthlyPlanning } = useQuery({
    queryKey: ['breakdown-monthly-planning', monthStr, ...clientIds],
    queryFn: async () => {
      const { data } = await supabase
        .from('monthly_planning')
        .select('client_id, revenue_target')
        .in('client_id', clientIds)
        .eq('month', currentMonth)
        .eq('year', currentYear);
      const map: Record<string, number> = {};
      (data || []).forEach(r => { map[r.client_id] = Number(r.revenue_target) || 0; });
      return map;
    },
    staleTime: 5 * 60 * 1000,
    enabled: clientIds.length > 0,
  });

  // Optional per-pipeline targets
  const { data: pipelineTargets } = useQuery({
    queryKey: ['breakdown-pipeline-targets', monthStr, ...clientIds],
    queryFn: async () => {
      const { data } = await supabase
        .from('pipeline_monthly_targets')
        .select('client_id, pipeline_pipedrive_id, revenue_target')
        .in('client_id', clientIds)
        .eq('month', currentMonth)
        .eq('year', currentYear);
      return data || [];
    },
    staleTime: 5 * 60 * 1000,
    enabled: clientIds.length > 0,
  });

  // Previous cycle deals per client (won_date within each client's prevStart–prevEnd)
  const { data: prevDeals } = useQuery({
    queryKey: ['breakdown-prev', ...clientIds.map(id =>
      `${id}-${format(clientCycles[id].prevStart, 'yyyy-MM-dd')}`)],
    queryFn: async () => {
      // Fetch all at once with the widest possible range, then filter per client
      const allPrevStarts = clientIds.map(id => clientCycles[id].prevStart);
      const allPrevEnds   = clientIds.map(id => clientCycles[id].prevEnd);
      const globalMin = format(allPrevStarts.reduce((a, b) => isBefore(a, b) ? a : b), 'yyyy-MM-dd');
      const globalMax = format(allPrevEnds.reduce((a, b)   => isAfter(a, b)  ? a : b), 'yyyy-MM-dd');

      const { data } = await supabase
        .from('pipedrive_deals')
        .select('amount, pipeline_id, client_id, won_date')
        .in('client_id', clientIds)
        .eq('status', 'won')
        .gte('won_date', globalMin)
        .lte('won_date', globalMax);
      return filterDealsToClientPipelines(data || [], clientIds);
    },
    staleTime: 30 * 60 * 1000,
    enabled: clientIds.length > 0,
  });

  // Current cycle deals per client
  const { data: currentDeals, isLoading: currentLoading } = useQuery({
    queryKey: ['breakdown-current', ...clientIds.map(id =>
      `${id}-${format(clientCycles[id].start, 'yyyy-MM-dd')}`)],
    queryFn: async () => {
      const allStarts = clientIds.map(id => clientCycles[id].start);
      const allEnds   = clientIds.map(id => clientCycles[id].end);
      const globalMin = format(allStarts.reduce((a, b) => isBefore(a, b) ? a : b), 'yyyy-MM-dd');
      const globalMax = format(allEnds.reduce((a, b)   => isAfter(a, b)  ? a : b), 'yyyy-MM-dd');

      const { data } = await supabase
        .from('pipedrive_deals')
        .select('amount, pipeline_id, client_id, won_date')
        .in('client_id', clientIds)
        .eq('status', 'won')
        .gte('won_date', globalMin)
        .lte('won_date', globalMax);
      return filterDealsToClientPipelines(data || [], clientIds);
    },
    staleTime: 2 * 60 * 1000,
    enabled: clientIds.length > 0,
  });

  // Save per-pipeline target
  const upsertTarget = useMutation({
    mutationFn: async ({
      clientId,
      pipelinePipedriveId,
      revenueTarget,
    }: {
      clientId: string;
      pipelinePipedriveId: string;
      revenueTarget: number;
    }) => {
      const { error } = await supabase
        .from('pipeline_monthly_targets')
        .upsert(
          {
            client_id: clientId,
            pipeline_pipedrive_id: pipelinePipedriveId,
            month: currentMonth,
            year: currentYear,
            revenue_target: revenueTarget,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'client_id,pipeline_pipedrive_id,month,year' }
        );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breakdown-pipeline-targets', monthStr] });
      toast({ title: 'Meta salva com sucesso.' });
    },
    onError: (error: Error) => {
      console.error('[upsertTarget] failed:', error.message);
      toast({ title: 'Erro ao salvar meta', description: error.message, variant: 'destructive' });
    },
  });

  // ─── Build structured data ────────────────────────────────────────────────

  const clientGroups: ClientGroup[] = useMemo(() => {
    if (!pipelines || clientIds.length === 0) return [];

    const currencyMap: Record<string, string> = {};
    const clientNameMap: Record<string, string> = {};
    (clientsInfo || []).forEach(c => { currencyMap[c.id] = c.currency || 'EUR'; });
    (clientsInfo || []).forEach(c => { clientNameMap[c.id] = c.name || 'Cliente'; });

    return clientIds.map(clientId => {
      const { start: cycleStart, end: cycleEnd, prevStart, prevEnd } = clientCycles[clientId];
      const weeks = clientWeeks[clientId] ?? [];
      const totalBizDays = getBusinessDaysInRange(cycleStart, cycleEnd);

      const clientPipelines = (pipelines || []).filter(p => p.client_id === clientId);
      const currency = currencyMap[clientId] || 'EUR';
      const accountTarget = monthlyPlanning?.[clientId] ?? 0;

      // Check if any pipeline-level targets were saved for this client
      const hasPipelineTargets = (pipelineTargets || []).some(t => t.client_id === clientId);

      const pipelineRows: PipelineRow[] = clientPipelines.map(pipeline => {
        const pipedriveId = pipeline.pipedrive_id;

        // Previous cycle realized
        const prevRealized = (prevDeals || [])
          .filter(d =>
            d.client_id === clientId &&
            d.pipeline_id === pipedriveId &&
            d.won_date >= format(prevStart, 'yyyy-MM-dd') &&
            d.won_date <= format(prevEnd, 'yyyy-MM-dd')
          )
          .reduce((s, d) => s + (Number(d.amount) || 0), 0);

        // Per-pipeline target: use stored value if available, else 0 (don't guess)
        const targetRecord = (pipelineTargets || []).find(
          t => t.client_id === clientId && t.pipeline_pipedrive_id === pipedriveId
        );
        const pipelineTarget = targetRecord ? Number(targetRecord.revenue_target) : 0;
        const hasCustomTarget = !!targetRecord;

        // Only use per-pipeline target — never distribute account target equally
        const effectiveTarget = pipelineTarget;

        const daysInCycle = differenceInDays(cycleEnd, cycleStart) + 1;
        const weeksInCycle = daysInCycle / 7;
        const expectedDaily = totalBizDays > 0 ? effectiveTarget / totalBizDays : 0;
        const expectedWeekly = weeksInCycle > 0 ? effectiveTarget / weeksInCycle : 0;

        // Per-week actuals
        const weekData: WeekData[] = weeks.map(week => {
          const bizDays = getBusinessDaysInRange(week.start, week.end);
          const expected = expectedDaily * bizDays;

          const realized = (currentDeals || [])
            .filter(d =>
              d.client_id === clientId &&
              d.pipeline_id === pipedriveId &&
              d.won_date >= format(week.start, 'yyyy-MM-dd') &&
              d.won_date <= format(week.end, 'yyyy-MM-dd')
            )
            .reduce((s, d) => s + (Number(d.amount) || 0), 0);

          const missing = expected - realized;
          const isPast = isAfter(today, week.end);
          const isCurrent = !isBefore(today, week.start) && !isAfter(today, week.end);

          return { label: week.label, start: week.start, end: week.end, businessDays: bizDays, expected, realized, missing, isPast, isCurrent };
        });

        const totalRealized = weekData.reduce((s, w) => s + w.realized, 0);
        const totalMissing = effectiveTarget - totalRealized;

        return {
          pipelineId: pipedriveId,
          pipelineName: pipeline.name,
          prevRealized,
          pipelineTarget: effectiveTarget,
          hasCustomTarget,
          expectedWeekly,
          expectedDaily,
          weekData,
          totalRealized,
          totalMissing,
        };
      });

      const totalPrevRealized = pipelineRows.reduce((s, p) => s + p.prevRealized, 0);
      const totalRealized = pipelineRows.reduce((s, p) => s + p.totalRealized, 0);
      const totalMissing = accountTarget - totalRealized;

      const remainingBizDays = !isAfter(today, cycleEnd)
        ? getBusinessDaysInRange(today, cycleEnd)
        : 0;
      const newExpectedDaily = remainingBizDays > 0 ? totalMissing / remainingBizDays : 0;

      const cycleLabel = `${format(cycleStart, 'dd/MM')} – ${format(cycleEnd, 'dd/MM')}`;

      return {
        clientId,
        displayName: clientNameMap[clientId] || 'Cliente',
        currency,
        cycleStart,
        cycleEnd,
        cycleLabel,
        accountTarget,
        hasPipelineTargets,
        pipelineRows,
        totalPrevRealized,
        totalRealized,
        totalMissing,
        remainingBizDays,
        newExpectedDaily,
        totalBizDays,
      };
    });
  }, [pipelines, monthlyPlanning, pipelineTargets, prevDeals, currentDeals, clientsInfo, clientIds, clientCycles, clientWeeks, today.toDateString()]);

  return {
    clientGroups,
    allWeeks,
    clientWeeks,
    isLoading: pipelinesLoading || currentLoading,
    currentMonth,
    currentYear,
    today,
    upsertTarget: upsertTarget.mutate,
    isSaving: upsertTarget.isPending,
  };
}
