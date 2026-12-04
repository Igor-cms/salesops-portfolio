import { useCallback } from 'react';
import { format, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import {
  computeCommissions,
  computeUserTotal,
  FALLBACK_EXCHANGE_RATES,
  fetchRawCommissionData,
  type RawCommissionData,
} from './useCommissionData';

/**
 * Hook that exposes a function to calculate total commissions for a given month/year.
 * Delegates to `computeCommissions` so calculation rules stay in lock-step with
 * the Commissions page UI — no more silent drift between this hook and useCommissionData.
 */
export function useCommissionTotal() {
  const calculateCommissionTotal = useCallback(async (
    month: string, // "01"-"12"
    year: string,
    exchangeRates: Record<string, number> = FALLBACK_EXCHANGE_RATES,
  ): Promise<number> => {
    try {
      const startDate = `${year}-${month}-01`;
      const monthStart = format(startOfMonth(parseISO(startDate)), 'yyyy-MM-dd');
      const monthEnd = format(endOfMonth(parseISO(startDate)), 'yyyy-MM-dd');

      const raw: RawCommissionData = await fetchRawCommissionData(monthStart, monthEnd);

      const summaries = computeCommissions(raw, exchangeRates);
      return summaries.reduce((sum, uc) => sum + computeUserTotal(uc), 0);
    } catch (error) {
      console.error('Error calculating commission total:', error);
      return 0;
    }
  }, []);

  return { calculateCommissionTotal };
}
