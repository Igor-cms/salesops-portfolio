import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface StageHistoryRow {
  id: string;
  client_id: string;
  deal_pipedrive_id: string;
  pipeline_id: string | null;
  from_stage_id: string | null;
  to_stage_id: string | null;
  changed_at: string;
  is_resolved_event: boolean;
  resolved_status: string | null;
}

export function useStageHistory(
  clientId: string | null | undefined,
  dealPipedriveId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['sp_stage_history_deal', clientId, dealPipedriveId],
    enabled: !!clientId && !!dealPipedriveId,
    queryFn: async (): Promise<StageHistoryRow[]> => {
      const { data, error } = await (supabase as any)
        .from('sp_stage_history')
        .select('*')
        .eq('client_id', clientId)
        .eq('deal_pipedrive_id', dealPipedriveId)
        .order('changed_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as StageHistoryRow[];
    },
  });
}
