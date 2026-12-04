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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function useCopilotActivityTypes(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['copilot-activity-types', clientId],
    enabled: !!clientId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<CopilotActivityType[]> => {
      const rpcClient = supabase as unknown as {
        rpc: (
          name: 'copilot_activity_types',
          args: { p_client_id: string | null | undefined },
        ) => PromiseLike<{ data: unknown; error: unknown }>;
      };
      const { data, error } = await rpcClient.rpc('copilot_activity_types', { p_client_id: clientId });
      if (error) throw error;
      if (!Array.isArray(data)) return [];
      return data.flatMap((row: unknown) => {
        if (!isRecord(row) || typeof row.type !== 'string') return [];
        const openCount = Number(row.open_count) || 0;
        return [{
          value: row.type,
          label: `${activityTypeLabel(row.type)} (${openCount})`,
          openCount,
        }];
      });
    },
  });
}
