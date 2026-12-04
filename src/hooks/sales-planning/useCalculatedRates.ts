import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type RateWindow = '90d' | '180d' | 'all' | 'last_4_cohorts';
export type CohortPeriod = 'weekly' | 'monthly' | null;

export interface CalculatedTransition {
  from_stage_id: string;
  to_stage_id: string;
  from_stage_name: string;
  to_stage_name: string;
  reached_from: number;
  reached_to: number;
  calculated_rate: number | null;
  avg_time_in_from_days: number | null;
}

export interface CalculatedStage {
  pipedrive_id: string;
  name: string;
  stage_order: number;
}

export interface CalculatedCohort {
  cohort_label: string;
  cohort_start: string;
  total_entered: number;
  reached_per_stage: Record<string, number>;
  won: number;
  lost: number;
  revenue: number;
  avg_cycle_days: number | null;
}

export interface CalculatedRatesResult {
  stages: CalculatedStage[];
  transitions: CalculatedTransition[];
  avg_cycle_days: number | null;
  avg_aov: number | null;
  resolved_deals_count: number;
  won_deals_count: number;
  history_events_count: number;
  cohorts: CalculatedCohort[];
}

export function useCalculatedRates(
  clientId: string | null | undefined,
  pipelineId: string | null | undefined,
  window: RateWindow = '90d',
  cohortPeriod: CohortPeriod = null,
) {
  return useQuery({
    queryKey: ['sp_calc_rates', clientId, pipelineId, window, cohortPeriod],
    enabled: !!clientId && !!pipelineId,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<CalculatedRatesResult> => {
      const { data, error } = await supabase.functions.invoke('sp-calculate-rates', {
        body: {
          client_id: clientId,
          pipeline_id: pipelineId,
          window,
          cohort_period: cohortPeriod,
        },
      });
      if (error) throw error;
      return data as CalculatedRatesResult;
    },
  });
}
