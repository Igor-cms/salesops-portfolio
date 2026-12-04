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
      const { data, error } = await (supabase as any)
        .from('pipedrive_pipelines')
        .select('pipedrive_id, name, active_flag')
        .eq('client_id', clientId)
        .order('name');
      if (error) throw error;
      return (data ?? [])
        .filter((p: any) => p.active_flag !== false)
        .map((p: any) => ({ pipedrive_id: String(p.pipedrive_id), name: p.name ?? 'Sem nome' }));
    },
  });
}
