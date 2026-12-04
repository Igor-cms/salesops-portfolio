import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface CommercialTerms {
  client_id: string;
  free_shipping_threshold: number | null;
  free_shipping_notes: string | null;
  moq_value: number | null;
  moq_unit: string | null;
  notes: string | null;
  source_url: string | null;
}

export interface CatalogItem {
  id: string;
  client_id: string;
  name: string;
  description: string | null;
  price: number | null;
  origin: string | null;
  roast: string | null;
  url: string | null;
  image_url: string | null;
  in_stock: boolean;
  sort_order: number;
}

export function useCommercialTerms(clientId: string | null | undefined) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['commercial-terms', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<CommercialTerms | null> => {
      const { data, error } = await (supabase as any)
        .from('client_commercial_terms')
        .select('client_id, free_shipping_threshold, free_shipping_notes, moq_value, moq_unit, notes, source_url')
        .eq('client_id', clientId as string)
        .maybeSingle();
      if (error) throw error;
      return (data as CommercialTerms) ?? null;
    },
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<CommercialTerms>) => {
      const { error } = await (supabase as any)
        .from('client_commercial_terms')
        .upsert(
          { client_id: clientId, ...patch, updated_at: new Date().toISOString() },
          { onConflict: 'client_id' },
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['commercial-terms', clientId] }),
  });

  return { terms: query.data ?? null, isLoading: query.isLoading, save };
}

export function useCatalogItems(clientId: string | null | undefined) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['catalog-items', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<CatalogItem[]> => {
      const { data, error } = await (supabase as any)
        .from('client_catalog_items')
        .select('id, client_id, name, description, price, origin, roast, url, image_url, in_stock, sort_order')
        .eq('client_id', clientId as string)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });
      if (error) throw error;
      return (data as CatalogItem[]) ?? [];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['catalog-items', clientId] });

  const upsert = useMutation({
    mutationFn: async (item: Partial<CatalogItem> & { name: string }) => {
      const payload: Record<string, unknown> = { ...item, client_id: clientId, updated_at: new Date().toISOString() };
      const { error } = await (supabase as any).from('client_catalog_items').upsert(payload);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('client_catalog_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { items: query.data ?? [], isLoading: query.isLoading, upsert, remove };
}
