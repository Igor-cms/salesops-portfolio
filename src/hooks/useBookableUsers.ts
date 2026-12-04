import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useRoleSimulationInject } from "./useRoleSimulationInject";

export interface BookableUser {
  id: string;
  full_name: string;
  email: string;
  is_calendar_connected?: boolean;
  roles?: string[];
}

/** @deprecated Use BookableUser instead */
export type SalesRep = BookableUser;

async function fetchBookableUsers(): Promise<BookableUser[]> {
  const { data, error } = await supabase.functions.invoke('calendar-booking', {
    body: { action: 'get_bookable_users' }
  });

  if (error) throw error;
  return data.bookableUsers || [];
}

const BOOKABLE_ROLES = ['manager', 'sales_rep', 'owner'];

/**
 * Hook para buscar usuários que podem receber reuniões (managers e sales_reps).
 * Cache de 5 minutos. Retorna instantaneamente ao navegar entre páginas.
 */
export function useBookableUsers() {
  const query = useQuery({
    queryKey: ['bookable-users'],
    queryFn: fetchBookableUsers,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  const injectedUsers = useRoleSimulationInject(
    query.data || [],
    BOOKABLE_ROLES
  );

  return {
    bookableUsers: injectedUsers,
    /** @deprecated Use bookableUsers instead */
    salesReps: injectedUsers,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

/** @deprecated Use useBookableUsers instead */
export const useSalesReps = useBookableUsers;
