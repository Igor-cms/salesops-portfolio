// Decide se a pessoa ainda precisa confirmar a comissão do mês passado.
//
// Só faz as duas checagens baratas — janela do mês e resposta já registrada.
// Se a pessoa TEM comissão é o próprio modal que descobre, porque isso exige
// recalcular as regras; ele se fecha sozinho quando o total dá zero.
import { useCallback, useMemo, useState } from 'react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { isWithinCommissionWindow } from '@/lib/businessDays';
import { isLegacyCommissionMonth } from '@/lib/commissionCheck';
import type { CustomTableClient } from './dbTypeBoundary';

// Tabela nova, ainda fora do types.ts gerado — ver useCommissionConfirmations.
const db = supabase as unknown as CustomTableClient;

export function useCommissionConfirmationPrompt(userId: string | undefined) {
  const [shouldAsk, setShouldAsk] = useState(false);
  const referenceMonth = useMemo(() => startOfMonth(subMonths(new Date(), 1)), []);

  /** Consulta e liga o modal se for o caso. Seguro chamar várias vezes. */
  const evaluate = useCallback(async () => {
    if (!userId) return;
    if (!isWithinCommissionWindow()) return;
    // Competência anterior ao início da conferência: já foi resolvida fora da
    // plataforma, não vira cobrança.
    if (isLegacyCommissionMonth(referenceMonth)) return;

    const { data, error } = await db
      .from<{ employee_status: string | null }>('commission_confirmations')
      .select('employee_status')
      .eq('profile_id', userId)
      .eq('reference_month', format(referenceMonth, 'yyyy-MM-dd'))
      .maybeSingle();

    if (error) {
      console.error('Erro ao checar confirmação de comissão:', error);
      return;
    }
    if (data?.employee_status) return; // já respondeu
    setShouldAsk(true);
  }, [userId, referenceMonth]);

  return { shouldAsk, evaluate, dismiss: () => setShouldAsk(false) };
}
