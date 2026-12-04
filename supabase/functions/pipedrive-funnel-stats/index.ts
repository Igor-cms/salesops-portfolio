import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface StageStats {
  pipedrive_stage_id: string;
  pipeline_id: string;
  deals_count: number;
  conversion_rate: number | null;
  total_conversion_rate: number | null;
}

interface FunnelDealRow {
  stage_id: string | null;
  status: string;
  pipeline_id: string | null;
  pipedrive_add_time: string | null;
}

function getDateRange(filter: string, month?: number, year?: number): { startDate: string; endDate: string } {
  // If month+year provided, use that specific month
  if (month && year) {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0); // last day of month
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
    };
  }

  const now = new Date();
  const endDate = now.toISOString().split('T')[0];

  switch (filter) {
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: start.toISOString().split('T')[0], endDate };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { startDate: start.toISOString().split('T')[0], endDate: end.toISOString().split('T')[0] };
    }
    case '12months': {
      const start = new Date(now);
      start.setMonth(start.getMonth() - 12);
      return { startDate: start.toISOString().split('T')[0], endDate };
    }
    case '3months':
    default: {
      const start = new Date(now);
      start.setMonth(start.getMonth() - 3);
      return { startDate: start.toISOString().split('T')[0], endDate };
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { client_id, pipeline_ids, activity_date_filter, month, year, start_date, end_date } = await req.json();

    if (!client_id) {
      return new Response(JSON.stringify({ error: "client_id required" }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const pipelineIdsToFetch: string[] = pipeline_ids || [];
    if (pipelineIdsToFetch.length === 0) {
      return new Response(JSON.stringify({ data: [] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Use explicit start_date/end_date if provided, otherwise fall back to month/year logic
    const { startDate, endDate } = (start_date && end_date)
      ? { startDate: start_date, endDate: end_date }
      : getDateRange(activity_date_filter || '3months', month, year);
    console.log(`Filter: start_date=${start_date}, end_date=${end_date}, month=${month}, year=${year}, date range: ${startDate} to ${endDate}`);

    // Fetch stages
    const stagesRes = await supabase
      .from("pipedrive_stages")
      .select("pipedrive_id, pipeline_id, stage_order, name")
      .eq("client_id", client_id)
      .in("pipeline_id", pipelineIdsToFetch)
      .eq("active_flag", true)
      .order("stage_order");

    const allStages = stagesRes.data || [];

    // Fetch ALL deals (open, won, lost) filtered by creation date (pipedrive_add_time)
    const pageSize = 1000;
    const allDeals: FunnelDealRow[] = [];
    let dealOffset = 0;
    while (true) {
      const { data } = await supabase
        .from("pipedrive_deals")
        .select("pipedrive_id, stage_id, status, pipeline_id, pipedrive_add_time")
        .eq("client_id", client_id)
        .in("pipeline_id", pipelineIdsToFetch)
        .in("status", ["open", "won", "lost"])
        .gte("pipedrive_add_time", startDate)
        .lte("pipedrive_add_time", endDate + "T23:59:59")
        .range(dealOffset, dealOffset + pageSize - 1);

      const page = (data ?? []) as FunnelDealRow[];
      if (page.length === 0) break;
      allDeals.push(...page);
      if (page.length < pageSize) break;
      dealOffset += pageSize;
    }

    console.log(`Total deals (open+won+lost) created in period: ${allDeals.length}, stages: ${allStages.length}`);

    const results: StageStats[] = [];

    for (const pipelineId of pipelineIdsToFetch) {
      const stages = allStages
        .filter(s => s.pipeline_id === pipelineId)
        .sort((a, b) => (a.stage_order || 0) - (b.stage_order || 0));

      if (stages.length === 0) continue;

      const pipelineDeals = allDeals.filter(d => d.pipeline_id === pipelineId);

      // Build stage order map
      const stageOrderMap = new Map<string, number>();
      stages.forEach((s, idx) => stageOrderMap.set(s.pipedrive_id, idx));

      const wonDeals = pipelineDeals.filter(d => d.status === 'won');
      const openDeals = pipelineDeals.filter(d => d.status === 'open');
      const lostDeals = pipelineDeals.filter(d => d.status === 'lost');
      const wonCount = wonDeals.length;

      // Cumulative volume per stage (Pipeline Health logic):
      // - Won deals count in ALL stages (they passed through every stage)
      // - Open deals count from first stage up to their current stage
      // - Lost deals count from first stage up to the stage where they stopped
      const cumulativeCounts = new Array(stages.length).fill(0);
      for (let i = 0; i < stages.length; i++) {
        // All won deals passed through every stage
        cumulativeCounts[i] += wonCount;

        // Open deals: count if their current stage_order >= current stage index
        for (const deal of openDeals) {
          const dealStageIdx = stageOrderMap.get(deal.stage_id);
          if (dealStageIdx !== undefined && dealStageIdx >= i) {
            cumulativeCounts[i]++;
          }
        }

        // Lost deals: count if their stage_order >= current stage index
        for (const deal of lostDeals) {
          const dealStageIdx = stageOrderMap.get(deal.stage_id);
          if (dealStageIdx !== undefined && dealStageIdx >= i) {
            cumulativeCounts[i]++;
          }
        }
      }

      // Stage-to-stage conversion rate
      const stageConvRates: (number | null)[] = [];
      for (let i = 0; i < stages.length; i++) {
        if (i < stages.length - 1 && cumulativeCounts[i] > 0) {
          stageConvRates.push(Math.round((cumulativeCounts[i + 1] / cumulativeCounts[i]) * 1000) / 10);
        } else {
          stageConvRates.push(null);
        }
      }

      // Total conversion: won / volume[i]
      const totalConvRates: (number | null)[] = [];
      for (let i = 0; i < stages.length; i++) {
        if (cumulativeCounts[i] > 0) {
          totalConvRates.push(Math.round((wonCount / cumulativeCounts[i]) * 1000) / 10);
        } else {
          totalConvRates.push(null);
        }
      }

      for (let i = 0; i < stages.length; i++) {
        results.push({
          pipedrive_stage_id: stages[i].pipedrive_id,
          pipeline_id: pipelineId,
          deals_count: cumulativeCounts[i],
          conversion_rate: stageConvRates[i],
          total_conversion_rate: totalConvRates[i],
        });
      }
    }

    return new Response(JSON.stringify({ data: results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
