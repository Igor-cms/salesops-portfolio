// sp-calculate-rates: calcula taxa esperada vs realizada por transição,
// ciclo médio e tempo médio em cada estágio. Opcionalmente agrupa por safra.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

interface ReqBody {
  client_id: string;
  pipeline_id: string;
  window?: '90d' | '180d' | 'all' | 'last_4_cohorts';
  cohort_period?: 'weekly' | 'monthly' | null;
}

function getErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error && error.message != null) {
    return String(error.message);
  }
  return String(error);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as ReqBody;
    if (!body.client_id || !body.pipeline_id) {
      return new Response(
        JSON.stringify({ error: 'client_id and pipeline_id required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const window = body.window ?? '90d';
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Stages do pipeline (ordenados)
    const { data: stages, error: stagesError } = await supabase
      .from('pipedrive_stages')
      .select('pipedrive_id, name, stage_order')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .order('stage_order', { ascending: true });

    if (stagesError) throw stagesError;
    const sortedStages = (stages ?? []).filter((s) => s.pipedrive_id);

    // Janela temporal
    let sinceIso: string | null = null;
    if (window === '90d') {
      sinceIso = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
    } else if (window === '180d') {
      sinceIso = new Date(Date.now() - 180 * 24 * 3600 * 1000).toISOString();
    }

    // Histórico
    let historyQuery = supabase
      .from('sp_stage_history')
      .select('deal_pipedrive_id, from_stage_id, to_stage_id, changed_at, is_resolved_event, resolved_status')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .order('changed_at', { ascending: true })
      .limit(50000);

    if (sinceIso) historyQuery = historyQuery.gte('changed_at', sinceIso);
    const { data: history, error: historyError } = await historyQuery;
    if (historyError) throw historyError;

    // Deals resolvidos (won/lost) na janela
    let dealsQuery = supabase
      .from('pipedrive_deals')
      .select('pipedrive_id, status, won_date, pipedrive_add_time, amount')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .in('status', ['won', 'lost'])
      .limit(50000);

    if (sinceIso) dealsQuery = dealsQuery.gte('updated_at', sinceIso);
    const { data: deals, error: dealsError } = await dealsQuery;
    if (dealsError) throw dealsError;

    const resolvedSet = new Set((deals ?? []).map((d) => String(d.pipedrive_id)));

    // Agrupa eventos por deal
    const eventsByDeal = new Map<string, typeof history>();
    for (const ev of history ?? []) {
      const key = String(ev.deal_pipedrive_id);
      if (!eventsByDeal.has(key)) eventsByDeal.set(key, []);
      eventsByDeal.get(key)!.push(ev);
    }

    // Para cada transição A→B (adjacente), conta deals que passaram por A e por B
    const transitions: Array<{
      from_stage_id: string;
      to_stage_id: string;
      from_stage_name: string;
      to_stage_name: string;
      reached_from: number;
      reached_to: number;
      calculated_rate: number | null;
      avg_time_in_from_days: number | null;
    }> = [];

    for (let i = 0; i < sortedStages.length - 1; i++) {
      const from = sortedStages[i];
      const to = sortedStages[i + 1];
      const fromId = String(from.pipedrive_id);
      const toId = String(to.pipedrive_id);

      let reachedFrom = 0;
      let reachedTo = 0;
      const timesInFrom: number[] = [];

      for (const [dealId, events] of eventsByDeal) {
        if (!resolvedSet.has(dealId)) continue;
        const stagesVisited = new Set<string>();
        let enteredFromAt: number | null = null;

        for (const ev of events) {
          if (ev.to_stage_id) stagesVisited.add(String(ev.to_stage_id));
          if (String(ev.to_stage_id) === fromId) enteredFromAt = new Date(ev.changed_at).getTime();
          if (String(ev.from_stage_id) === fromId && enteredFromAt) {
            timesInFrom.push((new Date(ev.changed_at).getTime() - enteredFromAt) / 86400000);
            enteredFromAt = null;
          }
        }
        if (stagesVisited.has(fromId)) reachedFrom++;
        if (stagesVisited.has(fromId) && stagesVisited.has(toId)) reachedTo++;
      }

      transitions.push({
        from_stage_id: fromId,
        to_stage_id: toId,
        from_stage_name: from.name ?? '',
        to_stage_name: to.name ?? '',
        reached_from: reachedFrom,
        reached_to: reachedTo,
        calculated_rate: reachedFrom > 0 ? reachedTo / reachedFrom : null,
        avg_time_in_from_days:
          timesInFrom.length > 0
            ? timesInFrom.reduce((a, b) => a + b, 0) / timesInFrom.length
            : null,
      });
    }

    // Ciclo médio (entrada no primeiro estágio → won_date)
    const wonDeals = (deals ?? []).filter((d) => d.status === 'won' && d.won_date);
    const cycles: number[] = [];
    let aovSum = 0;
    let aovCount = 0;
    for (const d of wonDeals) {
      const events = eventsByDeal.get(String(d.pipedrive_id));
      if (!events || events.length === 0) continue;
      const firstEntry = events[0];
      const wonMs = new Date(d.won_date as string).getTime();
      const firstMs = new Date(firstEntry.changed_at).getTime();
      if (wonMs > firstMs) cycles.push((wonMs - firstMs) / 86400000);
      const amt = Number(d.amount ?? 0);
      if (amt > 0) {
        aovSum += amt;
        aovCount++;
      }
    }

    const avgCycleDays = cycles.length > 0 ? cycles.reduce((a, b) => a + b, 0) / cycles.length : null;
    const avgAov = aovCount > 0 ? aovSum / aovCount : null;

    // Cohorts
    let cohorts: Array<{
      cohort_label: string;
      cohort_start: string;
      total_entered: number;
      reached_per_stage: Record<string, number>;
      won: number;
      lost: number;
      revenue: number;
      avg_cycle_days: number | null;
    }> = [];

    if (body.cohort_period) {
      const cohortMap = new Map<string, {
        start: Date;
        deals: Set<string>;
        reached: Map<string, number>;
        won: number;
        lost: number;
        revenue: number;
        cycles: number[];
      }>();

      for (const [dealId, events] of eventsByDeal) {
        if (events.length === 0) continue;
        const firstMs = new Date(events[0].changed_at).getTime();
        const d = new Date(firstMs);
        let label: string;
        let start: Date;
        if (body.cohort_period === 'weekly') {
          const day = d.getUTCDay();
          const monday = new Date(d);
          monday.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
          monday.setUTCHours(0, 0, 0, 0);
          start = monday;
          label = monday.toISOString().slice(0, 10);
        } else {
          start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
          label = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        }

        if (!cohortMap.has(label)) {
          cohortMap.set(label, {
            start,
            deals: new Set(),
            reached: new Map(),
            won: 0,
            lost: 0,
            revenue: 0,
            cycles: [],
          });
        }
        const c = cohortMap.get(label)!;
        c.deals.add(dealId);

        const visited = new Set<string>();
        for (const ev of events) {
          if (ev.to_stage_id) visited.add(String(ev.to_stage_id));
        }
        for (const stageId of visited) {
          c.reached.set(stageId, (c.reached.get(stageId) ?? 0) + 1);
        }

        const dealRow = (deals ?? []).find((x) => String(x.pipedrive_id) === dealId);
        if (dealRow?.status === 'won') {
          c.won++;
          c.revenue += Number(dealRow.amount ?? 0);
          if (dealRow.won_date) {
            const wonMs = new Date(dealRow.won_date as string).getTime();
            const firstMs = new Date(events[0].changed_at).getTime();
            if (wonMs > firstMs) c.cycles.push((wonMs - firstMs) / 86400000);
          }
        } else if (dealRow?.status === 'lost') {
          c.lost++;
        }
      }

      cohorts = Array.from(cohortMap.entries())
        .map(([label, v]) => ({
          cohort_label: label,
          cohort_start: v.start.toISOString(),
          total_entered: v.deals.size,
          reached_per_stage: Object.fromEntries(v.reached),
          won: v.won,
          lost: v.lost,
          revenue: v.revenue,
          avg_cycle_days: v.cycles.length > 0 ? v.cycles.reduce((a, b) => a + b, 0) / v.cycles.length : null,
        }))
        .sort((a, b) => a.cohort_start.localeCompare(b.cohort_start));

      if (window === 'last_4_cohorts') {
        cohorts = cohorts.slice(-4);
      }
    }

    return new Response(
      JSON.stringify({
        stages: sortedStages.map((s) => ({
          pipedrive_id: String(s.pipedrive_id),
          name: s.name,
          stage_order: s.stage_order,
        })),
        transitions,
        avg_cycle_days: avgCycleDays,
        avg_aov: avgAov,
        resolved_deals_count: resolvedSet.size,
        won_deals_count: wonDeals.length,
        history_events_count: history?.length ?? 0,
        cohorts,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('sp-calculate-rates error', err);
    return new Response(
      JSON.stringify({ error: getErrorMessage(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
