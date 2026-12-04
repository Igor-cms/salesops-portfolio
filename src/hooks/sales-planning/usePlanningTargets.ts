import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface PlanningTarget {
  id: string;
  client_id: string;
  pipeline_id: string;
  period_start: string;
  period_end: string;
  revenue_target: number;
  aov_override: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function usePlanningTargets(
  clientId: string | null | undefined,
  pipelineId: string | null | undefined,
  period: { start: string; end: string } | null,
) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['sp_planning_targets', clientId, pipelineId, period?.start, period?.end],
    enabled: !!clientId && !!pipelineId && !!period,
    queryFn: async (): Promise<PlanningTarget | null> => {
      if (!period) return null;
      const { data, error } = await (supabase as any)
        .from('sp_planning_targets')
        .select('*')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId)
        .eq('period_start', period.start)
        .eq('period_end', period.end)
        .maybeSingle();
      if (error) throw error;
      return (data as PlanningTarget) ?? null;
    },
  });

  const save = useMutation({
    mutationFn: async (input: { revenue_target: number; aov_override: number | null }) => {
      if (!clientId || !pipelineId || !period) throw new Error('missing context');
      const { data: userData } = await supabase.auth.getUser();
      const existing = query.data;
      if (existing) {
        const { error } = await (supabase as any)
          .from('sp_planning_targets')
          .update({
            revenue_target: input.revenue_target,
            aov_override: input.aov_override,
          })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from('sp_planning_targets')
          .insert({
            client_id: clientId,
            pipeline_id: pipelineId,
            period_start: period.start,
            period_end: period.end,
            revenue_target: input.revenue_target,
            aov_override: input.aov_override,
            created_by: userData.user?.id ?? null,
          });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sp_planning_targets'] });
    },
  });

  return { ...query, save };
}
