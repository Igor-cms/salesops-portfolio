import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ClientOffer {
  id: string;
  client_id: string;
  catalog_item_id: string | null;
  title: string;
  description: string | null;
  terms: string | null;
  valid_until: string | null;
  status: 'active' | 'accepted' | 'expired';
  sort_order: number;
}

export interface ImprovementAgreement {
  id: string;
  client_id: string;
  title: string;
  target_metric: string | null;
  baseline_value: number | null;
  goal_value: number | null;
  unit: string | null;
  due_date: string | null;
  owner: string | null;
  status: 'on_track' | 'at_risk' | 'done';
  progress_notes: string | null;
  sort_order: number;
}

export function useOffers(clientId: string | null | undefined) {
  const qc = useQueryClient();
  const key = ['client-offers', clientId];

  const query = useQuery({
    queryKey: key,
    enabled: !!clientId,
    queryFn: async (): Promise<ClientOffer[]> => {
      const { data, error } = await (supabase as any)
        .from('client_offers')
        .select('id, client_id, catalog_item_id, title, description, terms, valid_until, status, sort_order')
        .eq('client_id', clientId as string)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data as ClientOffer[]) ?? [];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const upsert = useMutation({
    mutationFn: async (offer: Partial<ClientOffer> & { title: string }) => {
      const { error } = await (supabase as any)
        .from('client_offers')
        .upsert({ ...offer, client_id: clientId, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('client_offers').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { offers: query.data ?? [], isLoading: query.isLoading, upsert, remove };
}

export function useAgreements(clientId: string | null | undefined) {
  const qc = useQueryClient();
  const key = ['improvement-agreements', clientId];

  const query = useQuery({
    queryKey: key,
    enabled: !!clientId,
    queryFn: async (): Promise<ImprovementAgreement[]> => {
      const { data, error } = await (supabase as any)
        .from('improvement_agreements')
        .select('id, client_id, title, target_metric, baseline_value, goal_value, unit, due_date, owner, status, progress_notes, sort_order')
        .eq('client_id', clientId as string)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data as ImprovementAgreement[]) ?? [];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const upsert = useMutation({
    mutationFn: async (agreement: Partial<ImprovementAgreement> & { title: string }) => {
      const { error } = await (supabase as any)
        .from('improvement_agreements')
        .upsert({ ...agreement, client_id: clientId, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('improvement_agreements').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { agreements: query.data ?? [], isLoading: query.isLoading, upsert, remove };
}
