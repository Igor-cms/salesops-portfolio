import { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './AuthContext';
import { useViewAs } from './ViewAsContext';

export interface Client {
  id: string;
  name: string;
  country: string | null;
  currency: string | null;
  logo_url: string | null;
  is_active: boolean;
  pipedrive_api_key: string | null;
  pipedrive_pipeline_id: string | null;
  excluded_owner_emails: string[] | null;
}

// Special IDs used only for the UI's aggregate account selector.
export const ALL_CLIENTS_ID = 'salesops-all-clients';
export const INTERNAL_ACCOUNT_CLIENT_ID = '00000000-0000-0000-0000-000000000001';

export const ALL_CLIENTS: Client = {
  id: ALL_CLIENTS_ID,
  name: 'All Clients',
  country: null,
  currency: 'BRL',
  logo_url: null,
  is_active: true,
  pipedrive_api_key: null,
  pipedrive_pipeline_id: null,
  excluded_owner_emails: null,
};

interface ClientContextType {
  clients: Client[];
  selectedClient: Client | null;
  setSelectedClient: (client: Client | null) => void;
  isLoading: boolean;
  refreshClients: () => Promise<void>;
  isAllClientsView: boolean;
}

const ClientContext = createContext<ClientContextType | undefined>(undefined);

export function ClientProvider({ children }: { children: ReactNode }) {
  const { user, isManager, isClient, effectiveUserId, effectiveIsManager, isLoading: authLoading } = useAuth();
  const { isViewingAs } = useViewAs();
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClient, setSelectedClientState] = useState<Client | null>(null);

  const setSelectedClient = (client: Client | null) => {
    setSelectedClientState(client);
    if (client) {
      localStorage.setItem('salesops-selected-client-id', client.id);
    } else {
      localStorage.removeItem('salesops-selected-client-id');
    }
  };
  const [isLoading, setIsLoading] = useState(true);
  const prevEffectiveUserId = useRef<string | null>(null);

  const fetchClients = async () => {
    // Wait for auth to finish loading to have correct isManager value
    if (!user || authLoading) {
      setClients([]);
      setSelectedClient(null);
      setIsLoading(false);
      return;
    }

    // Use effective values for ViewAs mode
    const targetUserId = effectiveUserId || user.id;
    const targetIsManager = effectiveIsManager;

    try {
      setIsLoading(true);
      
      let data: Client[] = [];

      if (isClient && !targetIsManager) {
        // Cliente externo: a tabela clients é negada (guarda segredos). Usa a
        // função segura que devolve só colunas públicas das contas acessíveis.
        const { data: portalClients, error } = await (supabase as any).rpc('portal_list_clients');
        if (error) throw error;
        data = ((portalClients || []) as any[]).map((c) => ({
          id: c.id,
          name: c.name,
          country: c.country,
          currency: c.currency,
          logo_url: c.logo_url,
          is_active: c.is_active,
          pipedrive_api_key: null,
          pipedrive_pipeline_id: null,
          excluded_owner_emails: null,
        }));
        setClients(data);
        const saved = localStorage.getItem('salesops-selected-client-id');
        const savedClient = saved ? data.find((c) => c.id === saved) : null;
        if (data.length > 0 && !selectedClient) setSelectedClient(savedClient || data[0]);
        prevEffectiveUserId.current = targetUserId;
        setIsLoading(false);
        return;
      }

      if (targetIsManager) {
        // Managers see all active clients
        const { data: allClients, error } = await supabase
          .from('clients')
          .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
          .eq('is_active', true as any)
          .order('name');

        if (error) throw error;
        data = allClients || [];
      } else {
        // Non-managers only see clients they are assigned to
        const { data: assignments, error: assignmentsError } = await supabase
          .from('client_user_assignments')
          .select('client_id')
          .eq('user_id', targetUserId);

        if (assignmentsError) throw assignmentsError;

        if (assignments && assignments.length > 0) {
          const clientIds = assignments.map(a => a.client_id);
          const { data: assignedClients, error } = await supabase
            .from('clients')
            .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
            .in('id', clientIds)
            .eq('is_active', true as any)
            .order('name');

          if (error) throw error;
          data = assignedClients || [];
        }
      }

      setClients(data);
      
      // Auto-select: prefer persisted client, then first client
      const viewAsUserChanged = prevEffectiveUserId.current !== targetUserId && isViewingAs;
      if (data.length > 0 && (!selectedClient || viewAsUserChanged)) {
        const savedClientId = localStorage.getItem('salesops-selected-client-id');
        const savedClient = savedClientId ? data.find(c => c.id === savedClientId) : null;
        setSelectedClient(savedClient || data[0]);
      }
      prevEffectiveUserId.current = targetUserId;
    } catch (error) {
      console.error('Error fetching clients:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Only fetch after auth is fully loaded to ensure isManager is correct
    if (user && !authLoading) {
      fetchClients();
    }
  }, [user, effectiveUserId, effectiveIsManager, authLoading, isViewingAs]);

  const refreshClients = async () => {
    await fetchClients();
  };

  const isAllClientsView = selectedClient?.id === ALL_CLIENTS_ID;

  return (
    <ClientContext.Provider
      value={{
        clients,
        selectedClient,
        setSelectedClient,
        isLoading,
        refreshClients,
        isAllClientsView,
      }}
    >
      {children}
    </ClientContext.Provider>
  );
}

export function useClient() {
  const context = useContext(ClientContext);
  if (context === undefined) {
    throw new Error('useClient must be used within a ClientProvider');
  }
  return context;
}