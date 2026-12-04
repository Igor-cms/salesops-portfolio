import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ExpectedRate {
  id: string;
  client_id: string;
  pipeline_id: string;
  from_stage_id: string;
  to_stage_id: string;
  expected_rate: number;
  updated_at: string;
}

export function useExpectedRates(clientId: string | null | undefined, pipelineId: string | null | undefined) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['sp_expected_rates', clientId, pipelineId],
    enabled: !!clientId && !!pipelineId,
    queryFn: async (): Promise<ExpectedRate[]> => {
      const { data, error } = await (supabase as any)
        .from('sp_expected_rates')
        .select('*')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId);
      if (error) throw error;
      return (data ?? []) as ExpectedRate[];
    },
  });

  const upsert = useMutation({
    mutationFn: async (input: {
      from_stage_id: string;
      to_stage_id: string;
      expected_rate: number;
    }) => {
      if (!clientId || !pipelineId) throw new Error('client/pipeline missing');
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await (supabase as any)
        .from('sp_expected_rates')
        .upsert(
          {
            client_id: clientId,
            pipeline_id: pipelineId,
            from_stage_id: input.from_stage_id,
            to_stage_id: input.to_stage_id,
            expected_rate: input.expected_rate,
            updated_by: userData.user?.id ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'client_id,pipeline_id,from_stage_id,to_stage_id' },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sp_expected_rates', clientId, pipelineId] });
    },
  });

  return { ...query, upsert };
}
