import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface ClientCalendar {
  id: string;
  name: string;
  google_calendar_email?: string | null;
  isConnected: boolean;
  isExpired: boolean;
  needsReconnect: boolean;
}

async function fetchClientCalendars(): Promise<ClientCalendar[]> {
  const { data, error } = await supabase.functions.invoke('calendar-booking', {
    body: { action: 'get_client_calendars' }
  });

  if (error) throw error;

  return (data?.clientCalendars || []).map((c: any) => ({
    id: c.id,
    name: c.name,
    google_calendar_email: c.email,
    isConnected: c.isConnected ?? false,
    isExpired: c.isExpired ?? false,
    needsReconnect: c.needsReconnect ?? false
  }));
}

/**
 * Hook para buscar calendários de clientes com cache de 5 minutos.
 * Usa lazy token refresh - tokens expirados são renovados em background.
 */
export function useClientCalendars() {
  const queryClient = useQueryClient();
  const hasTriggeredRefresh = useRef(false);
  
  const query = useQuery({
    queryKey: ['client-calendars'],
    queryFn: fetchClientCalendars,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  const clients = query.data ?? [];

  // Background token refresh for expired clients
  useEffect(() => {
    if (hasTriggeredRefresh.current || clients.length === 0 || query.isLoading) {
      return;
    }

    const clientsNeedingRefresh = clients.filter(
      c => c.isConnected && c.isExpired && !c.needsReconnect
    );

    if (clientsNeedingRefresh.length > 0) {
      hasTriggeredRefresh.current = true;
      
      console.log(`[useClientCalendars] Refreshing ${clientsNeedingRefresh.length} expired tokens`);
      
      supabase.functions.invoke('calendar-booking', {
        body: { action: 'refresh_client_calendars' }
      })
        .then(() => {
          console.log('[useClientCalendars] Background refresh completed');
          queryClient.invalidateQueries({ queryKey: ['client-calendars'] });
        })
        .catch((err) => {
          console.error('[useClientCalendars] Background refresh failed:', err);
        });
    }
  }, [clients, query.isLoading, queryClient]);

  const refetch = useCallback(() => {
    hasTriggeredRefresh.current = false;
    return query.refetch();
  }, [query]);

  return {
    clients,
    isLoading: query.isLoading,
    isRefreshing: query.isFetching && !query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch,
  };
}
