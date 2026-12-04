import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface SpDeal {
  pipedrive_id: string;
  title: string | null;
  organization_name: string | null;
  amount: number | null;
  stage_id: string | null;
  status: string | null;
  pipedrive_stage_change_time: string | null;
  pipedrive_add_time: string | null;
  owner_email: string | null;
  expected_close_date: string | null;
  won_date: string | null;
}

export function useClientDeals(
  clientId: string | null | undefined,
  pipelineId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['sp_deals', clientId, pipelineId],
    enabled: !!clientId && !!pipelineId,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<SpDeal[]> => {
      const { data, error } = await (supabase as any)
        .from('pipedrive_deals')
        .select('pipedrive_id, title, organization_name, amount, stage_id, status, pipedrive_stage_change_time, pipedrive_add_time, owner_email, expected_close_date, won_date')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId)
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as SpDeal[];
    },
  });
}
