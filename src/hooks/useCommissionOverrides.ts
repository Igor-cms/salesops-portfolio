// Ajustes manuais na comissão, por competência.
//
// O ajuste é por PARCELA (leads, reuniões, vendas), nunca no total: o total é
// soma, e editá-lo direto deixaria a linha com um número que os valores ao
// lado não explicam. Coluna nula = usar o que as regras calcularam.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, startOfMonth } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import type { CustomTableClient } from './dbTypeBoundary';

// Tabela nova, ainda fora do types.ts gerado.
const db = supabase as unknown as CustomTableClient;

export interface CommissionOverride {
  profile_id: string;
  reference_month?: string;
  updated_by?: string | null;
  updated_at?: string;
  valor_leads: number | null;
  valor_meetings: number | null;
  valor_deals: number | null;
  motivo: string | null;
}

export type OverridesByProfile = Record<string, CommissionOverride>;

/** As três parcelas calculadas pelas regras, para comparar com o ajuste. */
export interface CommissionParts {
  leads: number;
  meetings: number;
  deals: number;
}

/** Aplica o ajuste sobre o cálculo: o que for nulo continua vindo das regras. */
export function applyOverride(
  calculado: CommissionParts,
  override?: CommissionOverride | null,
): CommissionParts & { total: number; ajustado: boolean } {
  const leads = override?.valor_leads ?? calculado.leads;
  const meetings = override?.valor_meetings ?? calculado.meetings;
  const deals = override?.valor_deals ?? calculado.deals;
  return {
    leads,
    meetings,
    deals,
    total: leads + meetings + deals,
    ajustado:
      override != null &&
      (override.valor_leads != null ||
        override.valor_meetings != null ||
        override.valor_deals != null),
  };
}

const monthKey = (date: Date) => format(startOfMonth(date), 'yyyy-MM-dd');

const numOrNull = (v: unknown) => (v == null ? null : Number(v));

export function useCommissionOverrides(month: Date, managerId?: string | null) {
  const queryClient = useQueryClient();
  const reference = monthKey(month);

  const { data: overrides = {} } = useQuery<OverridesByProfile>({
    queryKey: ['commission-overrides', reference],
    queryFn: async () => {
      const { data, error } = await db
        .from<CommissionOverride>('commission_overrides')
        .select('profile_id, valor_leads, valor_meetings, valor_deals, motivo')
        .eq('reference_month', reference);
      if (error) throw error;
      const map: OverridesByProfile = {};
      for (const row of data ?? []) {
        map[row.profile_id] = {
          profile_id: row.profile_id,
          valor_leads: numOrNull(row.valor_leads),
          valor_meetings: numOrNull(row.valor_meetings),
          valor_deals: numOrNull(row.valor_deals),
          motivo: row.motivo,
        };
      }
      return map;
    },
  });

  const setOverride = useMutation({
    mutationFn: async ({
      profileId,
      leads,
      meetings,
      deals,
      motivo,
    }: {
      profileId: string;
      /** null em uma parcela = devolver essa parcela ao cálculo por regras. */
      leads: number | null;
      meetings: number | null;
      deals: number | null;
      motivo?: string | null;
    }) => {
      // Sem nenhuma parcela ajustada não há ajuste: a linha sai em vez de ficar
      // guardando três nulos.
      if (leads === null && meetings === null && deals === null) {
        const { error } = await db
          .from<CommissionOverride>('commission_overrides')
          .delete()
          .eq('profile_id', profileId)
          .eq('reference_month', reference);
        if (error) throw error;
        return;
      }

      const { error } = await db.from<CommissionOverride>('commission_overrides').upsert(
        {
          profile_id: profileId,
          reference_month: reference,
          valor_leads: leads,
          valor_meetings: meetings,
          valor_deals: deals,
          motivo: motivo?.trim() || null,
          updated_by: managerId ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'profile_id,reference_month' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commission-overrides', reference] });
    },
  });

  return { overrides, setOverride };
}
