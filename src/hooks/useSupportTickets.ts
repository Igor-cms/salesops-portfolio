import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type SupportStatus = 'open' | 'in_progress' | 'waiting_client' | 'resolved' | 'closed';
export type SupportPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface SupportTicket {
  id: string;
  client_id: string;
  deal_pipedrive_id: string | null;
  title: string;
  problem: string | null;
  needed_to_proceed: string | null;
  status: SupportStatus;
  priority: SupportPriority;
  sort_order: number;
  created_by: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

const TICKET_COLUMNS =
  'id, client_id, deal_pipedrive_id, title, problem, needed_to_proceed, status, priority, sort_order, created_by, assigned_to, created_at, updated_at, resolved_at';

/**
 * Tickets de suporte. Sem clientId traz todos (board interno do time); com
 * clientId escopa a uma conta (seção do portal). RLS garante que o cliente
 * externo só leia os próprios.
 */
export function useSupportTickets(clientId?: string | null) {
  const qc = useQueryClient();
  const key = ['support-tickets', clientId ?? 'all'];

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<SupportTicket[]> => {
      let q = (supabase as any)
        .from('support_tickets')
        .select(TICKET_COLUMNS)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (clientId) q = q.eq('client_id', clientId);
      const { data, error } = await q;
      if (error) throw error;
      return (data as SupportTicket[]) ?? [];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['support-tickets'] });
  };

  const createTicket = useMutation({
    mutationFn: async (
      input: Pick<SupportTicket, 'client_id' | 'title'> &
        Partial<Pick<SupportTicket, 'deal_pipedrive_id' | 'problem' | 'needed_to_proceed' | 'priority' | 'status'>>,
    ) => {
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from('support_tickets').insert({
        ...input,
        created_by: userData.user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const updateTicket = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<SupportTicket> }) => {
      const next: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
      if (patch.status === 'resolved' || patch.status === 'closed') {
        next.resolved_at = new Date().toISOString();
      } else if (patch.status) {
        next.resolved_at = null;
      }
      const { error } = await (supabase as any).from('support_tickets').update(next).eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const deleteTicket = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('support_tickets').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return {
    tickets: query.data ?? [],
    isLoading: query.isLoading,
    createTicket,
    updateTicket,
    deleteTicket,
    invalidate,
  };
}

export interface LinkedDeal {
  id: string;
  pipedrive_id: string;
  title: string | null;
  organization_name: string | null;
  amount: number | null;
  currency: string | null;
  stage: string | null;
  status: string | null;
  person_name: string | null;
}

/** Dados do deal vinculado a um ticket (pipedrive_deals.pipedrive_id). */
export function useLinkedDeal(dealPipedriveId: string | null | undefined) {
  return useQuery({
    queryKey: ['support-linked-deal', dealPipedriveId],
    enabled: !!dealPipedriveId,
    queryFn: async (): Promise<LinkedDeal | null> => {
      const { data, error } = await (supabase as any)
        .from('pipedrive_deals')
        .select('id, pipedrive_id, title, organization_name, amount, currency, stage, status, person_name')
        .eq('pipedrive_id', dealPipedriveId as string)
        .maybeSingle();
      if (error) throw error;
      return (data as LinkedDeal) ?? null;
    },
  });
}

export interface DealActivity {
  id: string;
  subject: string | null;
  type: string | null;
  done: boolean | null;
  due_date: string | null;
  marked_as_done_time: string | null;
  pipedrive_add_time: string | null;
  note: string | null;
  public_description: string | null;
}

/** Timeline de atividades do deal vinculado, mais recentes primeiro. */
export function useDealActivities(dealPipedriveId: string | null | undefined) {
  return useQuery({
    queryKey: ['support-deal-activities', dealPipedriveId],
    enabled: !!dealPipedriveId,
    queryFn: async (): Promise<DealActivity[]> => {
      const { data, error } = await (supabase as any)
        .from('pipedrive_activities')
        .select('id, subject, type, done, due_date, marked_as_done_time, pipedrive_add_time, note, public_description')
        .eq('deal_pipedrive_id', dealPipedriveId as string)
        .order('pipedrive_add_time', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data as DealActivity[]) ?? [];
    },
  });
}

export const SUPPORT_DEAL_URL = (pipedriveId: string) => `https://app.pipedrive.com/deal/${pipedriveId}`;
