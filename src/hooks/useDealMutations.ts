import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Deal } from '@/types/pipeline';

export type DealStatus = 'open' | 'won' | 'lost';

export interface UpdateDealFieldsData {
  title?: string;
  amount?: number;
  expected_close_date?: string;
  stage_id?: string;
  owner_id?: number;
}

export interface CreateDealData {
  title: string;
  org_name?: string;
  person_name?: string;
  pipeline_id?: number;
  stage_id?: number;
  value?: number;
  currency?: string;
  expected_close_date?: string;
  phone?: string;
  email?: string;
  notes?: string;
  probability?: number;
  // Rastreabilidade SDR -> receita: todo deal de New Clients nasce vinculado a
  // uma reunião de origem, OU declara explicitamente a ausência (inbound /
  // indicação) com motivo. Os dois mutuamente exclusivos.
  origin_meeting_id?: string | null;
  no_origin_reason?: string | null;
}

interface MutationResult {
  success: boolean;
  deal?: Deal;
}

export function useDealMutations(clientId: string) {
  const [isLoading, setIsLoading] = useState(false);

  const createDeal = async (dealData: CreateDealData): Promise<MutationResult> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-deal', {
        body: {
          action: 'create',
          client_id: clientId,
          data: dealData,
        },
      });

      if (error) {
        console.error('Error creating deal:', error);
        toast.error('Erro ao criar deal');
        return { success: false };
      }

      if (data?.error) {
        console.error('API error:', data.error);
        toast.error(data.error);
        return { success: false };
      }

      toast.success('Deal criado com sucesso!');
      return { success: true, deal: data.deal };
    } catch (err) {
      console.error('Error creating deal:', err);
      toast.error('Erro ao criar deal');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const updateDealStatus = async (
    dealId: string,
    status: DealStatus,
    lostReason?: string,
    wonAmount?: number
  ): Promise<MutationResult> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-deal', {
        body: {
          action: 'update_status',
          deal_id: dealId,
          client_id: clientId,
          data: {
            status,
            lost_reason: lostReason,
            won_amount: wonAmount,
          },
        },
      });

      if (error) {
        console.error('Error updating deal status:', error);
        toast.error('Erro ao atualizar status do deal');
        return { success: false };
      }

      if (data?.error) {
        console.error('API error:', data.error);
        toast.error(data.error);
        return { success: false };
      }

      const statusLabels = {
        won: 'Ganho',
        lost: 'Perdido',
        open: 'Reaberto',
      };
      toast.success(`Deal marcado como ${statusLabels[status]}!`);
      
      return { success: true, deal: data.deal };
    } catch (err) {
      console.error('Error updating deal status:', err);
      toast.error('Erro ao atualizar status do deal');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const updateDealFields = async (
    dealId: string,
    fields: UpdateDealFieldsData
  ): Promise<MutationResult> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-deal', {
        body: {
          action: 'update_fields',
          deal_id: dealId,
          client_id: clientId,
          data: fields,
        },
      });

      if (error) {
        console.error('Error updating deal fields:', error);
        toast.error('Erro ao atualizar deal');
        return { success: false };
      }

      if (data?.error) {
        console.error('API error:', data.error);
        toast.error(data.error);
        return { success: false };
      }

      toast.success('Deal atualizado com sucesso!');
      return { success: true, deal: data.deal };
    } catch (err) {
      console.error('Error updating deal fields:', err);
      toast.error('Erro ao atualizar deal');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const deleteDeal = async (dealId: string): Promise<{ success: boolean }> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-deal', {
        body: {
          action: 'delete',
          deal_id: dealId,
          client_id: clientId,
        },
      });

      if (error) {
        console.error('Error deleting deal:', error);
        toast.error('Erro ao apagar deal');
        return { success: false };
      }

      if (data?.error) {
        console.error('API error:', data.error);
        toast.error(data.error);
        return { success: false };
      }

      toast.success('Deal apagado com sucesso!');
      return { success: true };
    } catch (err) {
      console.error('Error deleting deal:', err);
      toast.error('Erro ao apagar deal');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  return {
    createDeal,
    updateDealStatus,
    updateDealFields,
    deleteDeal,
    isLoading,
  };
}
