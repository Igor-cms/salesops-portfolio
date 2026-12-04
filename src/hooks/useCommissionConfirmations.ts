// Confirmações da comissão de um mês, indexadas por pessoa.
//
// Duas telas leem isto: a Visão Geral de Comissões, onde o gestor dá o check, e
// a aba Comissões do Financeiro, onde quem paga confere se os dois lados
// bateram. Ficam no mesmo hook para não divergirem.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, startOfMonth } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import type { CustomTableClient } from './dbTypeBoundary';

// Tabela nova: ainda não está no types.ts gerado, e tipar por lá derrubaria a
// checagem do select inteiro. Mesmo recurso que a ficha usa para profiles.phone.
const db = supabase as unknown as CustomTableClient;

export interface CommissionConfirmation {
  profile_id: string;
  reference_month?: string;
  employee_status: 'correto' | 'contestado' | null;
  employee_confirmed_at: string | null;
  employee_note: string | null;
  employee_corrections: Record<string, number> | null;
  manager_confirmed_by: string | null;
  manager_confirmed_at: string | null;
}

export type ConfirmationsByProfile = Record<string, CommissionConfirmation>;

const monthKey = (date: Date) => format(startOfMonth(date), 'yyyy-MM-dd');

export function useCommissionConfirmations(month: Date, managerId?: string | null) {
  const queryClient = useQueryClient();
  const reference = monthKey(month);

  const { data: confirmations = {}, isLoading } = useQuery<ConfirmationsByProfile>({
    queryKey: ['commission-confirmations', reference],
    queryFn: async () => {
      const { data, error } = await db
        .from<CommissionConfirmation>('commission_confirmations')
        .select(
          'profile_id, employee_status, employee_confirmed_at, employee_note, employee_corrections, manager_confirmed_by, manager_confirmed_at',
        )
        .eq('reference_month', reference);
      if (error) throw error;
      const map: ConfirmationsByProfile = {};
      for (const row of data ?? []) {
        map[row.profile_id] = row;
      }
      return map;
    },
  });

  const setManagerConfirmation = useMutation({
    mutationFn: async ({ profileId, confirmed }: { profileId: string; confirmed: boolean }) => {
      const { error } = await db.from<CommissionConfirmation>('commission_confirmations').upsert(
        {
          profile_id: profileId,
          reference_month: reference,
          manager_confirmed_by: confirmed ? managerId ?? null : null,
          manager_confirmed_at: confirmed ? new Date().toISOString() : null,
        },
        { onConflict: 'profile_id,reference_month' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commission-confirmations', reference] });
    },
  });

  /**
   * Visto da própria pessoa, dado na página de Comissões.
   *
   * É a MESMA linha que o modal pós-check-out grava e que o Financeiro lê:
   * confirmar aqui apaga o modal e acende o visto do colaborador lá.
   */
  const setEmployeeConfirmation = useMutation({
    mutationFn: async ({ profileId, confirmed }: { profileId: string; confirmed: boolean }) => {
      const { error } = await db.from<CommissionConfirmation>('commission_confirmations').upsert(
        {
          profile_id: profileId,
          reference_month: reference,
          employee_status: confirmed ? 'correto' : null,
          employee_confirmed_at: confirmed ? new Date().toISOString() : null,
          // Confirmar ou desmarcar limpa a contestação junto: o estado nunca
          // fica "correto, mas com a correção antiga pendurada".
          employee_note: null,
          employee_corrections: null,
        },
        { onConflict: 'profile_id,reference_month' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commission-confirmations', reference] });
    },
  });

  return { confirmations, isLoading, setManagerConfirmation, setEmployeeConfirmation };
}
