import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { format, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import {
  computeCommissions,
  computeUserTotal,
  normalizeRule,
  normalizeIsActive,
  TZ_OFFSET,
  FALLBACK_EXCHANGE_RATES,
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

      const fetchTable = async (table: string, filters?: Record<string, any>) => {
        let query = supabase.from(table as any).select('*');
        if (filters) {
          Object.entries(filters).forEach(([key, value]) => {
            if (key === 'gte') {
              Object.entries(value).forEach(([col, val]) => { query = query.gte(col, val); });
            } else if (key === 'lte') {
              Object.entries(value).forEach(([col, val]) => { query = query.lte(col, val); });
            } else {
              query = query.eq(key, value);
            }
          });
        }
        const result = await query;
        return (result.data || []) as any[];
      };

      const [rulesData, profilesData, userRolesData, checkoutLogsData, meetingsData, dealsData, clientsData] = await Promise.all([
        fetchTable('commission_rules', { is_active: true }),
        fetchTable('profiles', { is_approved: true }),
        fetchTable('user_roles'),
        fetchTable('daily_checkin_logs', { gte: { log_date: monthStart }, lte: { log_date: monthEnd } }),
        fetchTable('meetings', {
          gte: { scheduled_at: `${monthStart}T00:00:00${TZ_OFFSET}` },
          lte: { scheduled_at: `${monthEnd}T23:59:59${TZ_OFFSET}` },
        }),
        fetchTable('pipedrive_deals', { status: 'won', gte: { won_date: monthStart }, lte: { won_date: monthEnd } }),
        fetchTable('clients'),
      ]);

      const raw: RawCommissionData = {
        rules: (rulesData as any[]).map(normalizeRule),
        profiles: profilesData.map((p: any) => ({
          id: p.id,
          email: p.email,
          full_name: p.full_name,
          is_active: normalizeIsActive(p.is_active),
        })),
        userRoles: userRolesData,
        checkoutLogs: checkoutLogsData,
        meetings: meetingsData,
        deals: dealsData,
        clients: clientsData,
      };

      const summaries = computeCommissions(raw, exchangeRates);
      return summaries.reduce((sum, uc) => sum + computeUserTotal(uc), 0);
    } catch (error) {
      console.error('Error calculating commission total:', error);
      return 0;
    }
  }, []);

  return { calculateCommissionTotal };
}
