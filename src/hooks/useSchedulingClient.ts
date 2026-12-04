import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useSchedulingClient() {
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ['scheduling-client', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from('profiles')
        .select('scheduling_client_id')
        .eq('id', user.id)
        .single();
      
      if (error) throw error;
      return (data as any)?.scheduling_client_id as string | null;
    },
    enabled: !!user?.id,
    staleTime: 2 * 60 * 1000,
  });

  return {
    schedulingClientId: query.data ?? null,
    isLoading: query.isLoading,
  };
}
