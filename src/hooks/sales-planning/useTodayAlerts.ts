import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface TodayAlert {
  id: string;
  type: 'proposal_stalled' | 'meeting_today' | 'meeting_tomorrow' | 'response_no_followup' | 'deal_stagnant' | 'no_first_contact';
  priority: number;
  deal_pipedrive_id?: string;
  deal_title?: string;
  organization?: string;
  amount?: number;
  suggested_action: string;
  due_label: string;
  pipedrive_url?: string;
  meeting_id?: string;
}

export interface TodayAlertsResult {
  alerts: TodayAlert[];
  gap: {
    new_deals_today: number;
    avg_new_deals_per_day_last_14d: number;
    deficit: number;
  };
}

export function useTodayAlerts(
  clientId: string | null | undefined,
  pipelineId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['sp_today_alerts', clientId, pipelineId],
    enabled: !!clientId && !!pipelineId,
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<TodayAlertsResult> => {
      const { data, error } = await supabase.functions.invoke('sp-today-alerts', {
        body: { client_id: clientId, pipeline_id: pipelineId },
      });
      if (error) throw error;
      return data as TodayAlertsResult;
    },
  });
}
