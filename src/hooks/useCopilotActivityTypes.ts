// Tipos de atividade que a conta REALMENTE usa, para o filtro do Copiloto.
// A lista fixa no código não tinha "instagram" (o 2º tipo mais comum do CRM) —
// aqui a fonte é o próprio banco, então tipo novo aparece sem deploy.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { activityTypeLabel } from '@/hooks/useActivitiesStatus';

export interface CopilotActivityType {
  value: string;
  label: string;
  openCount: number;
}

export function useCopilotActivityTypes(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['copilot-activity-types', clientId],
    enabled: !!clientId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<CopilotActivityType[]> => {
      const { data, error } = await (supabase as any).rpc('copilot_activity_types', {
        p_client_id: clientId,
      });
      if (error) throw error;
      return ((data || []) as { type: string; open_count: number }[]).map(r => ({
        value: r.type,
        label: `${activityTypeLabel(r.type)} (${r.open_count})`,
        openCount: Number(r.open_count) || 0,
      }));
    },
  });
}
