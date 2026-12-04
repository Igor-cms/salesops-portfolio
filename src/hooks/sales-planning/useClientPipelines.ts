import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface SpPipeline {
  pipedrive_id: string;
  name: string;
}

export function useClientPipelines(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['sp_pipelines', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<SpPipeline[]> => {
      const { data, error } = await supabase
        .from('pipedrive_pipelines')
        .select('pipedrive_id, name, active_flag')
        .eq('client_id', clientId)
        .order('name');
      if (error) throw error;
      return (data ?? [])
        .filter((pipeline) => pipeline.active_flag !== false)
        .map((pipeline) => ({ pipedrive_id: String(pipeline.pipedrive_id), name: pipeline.name ?? 'Sem nome' }));
    },
  });
}
