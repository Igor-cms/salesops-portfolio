import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { parseJsonField } from '@/lib/parseJsonField';
import { computeDealCommissionOriginal } from '@/lib/dealCommission';
import type { Database } from '@/integrations/supabase/types';

type CommissionRuleRow = Database['public']['Tables']['commission_rules']['Row'];
type UserRoleRow = Database['public']['Tables']['user_roles']['Row'];
type CheckinLogRow = Database['public']['Tables']['daily_checkin_logs']['Row'];
type CommissionMeetingRow = Database['public']['Tables']['meetings']['Row'];
type CommissionDealRow = Database['public']['Tables']['pipedrive_deals']['Row'];
type CommissionClientRow = Database['public']['Tables']['clients']['Row'];
type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export interface CommissionRule {
  id: string;
  client_id: string | null;
  user_id: string | null;
  target_user_ids: string[] | null;
  rule_type: string;
  scope: string;
  activity_type: string | null;
  percentage: number | null;
  fixed_amount: number | null;
  product_type: string | null;
  bonus_threshold: number | null;
  bonus_amount: number | null;
  target_role: string | null;
  excluded_user_ids: string[] | null;
  is_active: boolean;
  created_at?: string | null;
}

export interface CommissionProfile {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
}

export interface LeadDetail {
  id: string;
  date: string;
  count: number;
  client_id: string;
  commission: number;
}

export interface MeetingDetail {
  id: string;
  guest_company: string;
  guest_name: string;
  scheduled_at: string;
  status: string;
  client_id: string;
  commission: number;
}

export interface DealDetail {
  id: string;
  title: string;
  amount: number;
  amountOriginal: number;
  currency: string;
  won_date: string;
  commission: number;
  client_id: string;
}

export interface UserCommissionSummary {
  userId: string;
  userName: string;
  userEmail: string;
  isActive: boolean;
  // True when user has 'manager' or 'sales_rep' role explicitly. Owner-only or
  // developer-only users are not part of the commission program; their data
  // (if present) still counts toward team totals but they are hidden from the lists.
  isCommissionableRole: boolean;
  leads: { count: number; value: number };
  meetings: { count: number; value: number };
  deals: { count: number; revenue: number; commission: number; revenueTotalBonus: number };
  total: number;
  details: {
    leadsList: LeadDetail[];
    meetingsList: MeetingDetail[];
    dealsList: DealDetail[];
  };
}

interface UseCommissionDataResult {
  userCommissions: UserCommissionSummary[];
  myCommission: UserCommissionSummary | null;
  isLoading: boolean;
  profiles: CommissionProfile[];
  rules: CommissionRule[];
  exchangeRates: Record<string, number>;
  usedFallbackRates: boolean;
  clientNames: Record<string, string>;
  refetch: () => void;
}

export const COMMISSIONABLE_MEETING_STATUSES = ['completed'] as const;

export function isNonCommissionableMeeting(status: string | null | undefined): boolean {
  // Only 'completed' meetings generate commission. Anything else (scheduled,
  // no_show, rescheduled, sales_rep_missed, cancelled, null...) is non-commissionable.
  return status !== 'completed';
}

export function computeUserTotal(uc: Pick<UserCommissionSummary, 'leads' | 'meetings' | 'deals'>): number {
  return uc.leads.value + uc.meetings.value + uc.deals.commission + uc.deals.revenueTotalBonus;
}

// Brazil (São Paulo) offset — Brazil no longer observes DST since 2019
export const TZ_OFFSET = '-03:00';

export const FALLBACK_EXCHANGE_RATES: Record<string, number> = { BRL: 1, EUR: 6.20, USD: 5.20 };

const toNum = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : 0;
};

// Profile.is_active is stored as TEXT (legacy column). Default = active when null.
// Inactive only when explicitly 'false' / '0' / 'no'. Mirrors AuthContext normalization.
export const normalizeIsActive = (raw: unknown): boolean => {
  if (raw === false) return false;
  if (raw === true) return true;
  if (raw == null) return true;
  const s = String(raw).toLowerCase().trim();
  return !(s === 'false' || s === '0' || s === 'no');
};

export const normalizeRule = (r: CommissionRuleRow): CommissionRule => ({
  id: r.id,
  client_id: r.client_id,
  user_id: r.user_id,
  rule_type: r.rule_type,
  scope: r.scope ?? '',
  activity_type: r.activity_type,
  fixed_amount: toNum(r.fixed_amount),
  percentage: toNum(r.percentage),
  bonus_amount: toNum(r.bonus_amount),
  bonus_threshold: r.bonus_threshold == null ? null : toNum(r.bonus_threshold),
  target_user_ids: parseJsonField<string>(r.target_user_ids),
  excluded_user_ids: parseJsonField<string>(r.excluded_user_ids),
  product_type: r.product_type,
  target_role: r.target_role,
  is_active: r.is_active ?? false,
  created_at: r.created_at,
});

export interface RawCommissionData {
  rules: CommissionRule[];
  profiles: CommissionProfile[];
  userRoles: UserRoleRow[];
  checkoutLogs: CheckinLogRow[];
  meetings: CommissionMeetingRow[];
  deals: CommissionDealRow[];
  clients: CommissionClientRow[];
}

const EMPTY_RAW: RawCommissionData = {
  rules: [], profiles: [], userRoles: [], checkoutLogs: [], meetings: [], deals: [], clients: [],
};

// Pure computation: takes the raw rows + exchange rates and returns the per-user
// summaries. Kept side-effect free so it can be re-evaluated cheaply by useMemo
// when the exchange rate stream resolves *without* refetching from Supabase.
// Exported so useCommissionTotal can share the same logic — keep both call sites
// pointing at THIS function to avoid the historical drift between the two hooks.
export function computeCommissions(raw: RawCommissionData, exchangeRates: Record<string, number>): UserCommissionSummary[] {
  const { rules, profiles, userRoles, checkoutLogs, meetings, deals, clients } = raw;

  const rolesByUserId: Record<string, string[]> = {};
  userRoles.forEach((ur) => {
    if (!rolesByUserId[ur.user_id]) rolesByUserId[ur.user_id] = [];
    rolesByUserId[ur.user_id].push(ur.role);
  });

  const resolveRuleForUser = (activityType: string, userId: string): CommissionRule | undefined => {
    const userRolesList = rolesByUserId[userId] || [];
    const applicable = rules
      .filter(r => r.activity_type === activityType && r.is_active)
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    const specificUser = applicable.find(
      r => r.scope === 'specific_user' && (
        (r.target_user_ids && r.target_user_ids.includes(userId)) || r.user_id === userId
      )
    );
    if (specificUser) return specificUser;

    const specificRole = applicable.find(
      r => r.scope === 'specific_role' && r.target_role && userRolesList.includes(r.target_role)
    );
    if (specificRole) return specificRole;

    return applicable.find(r => r.scope === 'global');
  };

  const clientCurrencyMap: Record<string, string> = {};
  clients.forEach((c) => { clientCurrencyMap[c.id] = c.currency || 'BRL'; });

  const emailToUserId: Record<string, string> = {};
  profiles.forEach(p => { emailToUserId[p.email] = p.id; });

  const warnedCurrencies = new Set<string>();
  const convertToBRL = (amount: number, currency: string): number => {
    const rate = exchangeRates[currency];
    if (rate === undefined && currency && !warnedCurrencies.has(currency)) {
      warnedCurrencies.add(currency);
      console.warn(`No exchange rate for currency "${currency}"; treating as 1:1 with BRL.`);
    }
    return amount * (rate || 1);
  };

  const round2 = (n: number) => Math.round(n * 100) / 100;

  const resolveDealCurrency = (deal: CommissionDealRow): string => {
    const fromDeal = typeof deal.currency === 'string' && deal.currency.length > 0 ? deal.currency : null;
    if (fromDeal) return fromDeal;
    return clientCurrencyMap[deal.client_id] || 'BRL';
  };

  // Build a per-user role set so we can flag who is part of the commission
  // program (manager / sales_rep) vs. owner-only / developer-only users.
  const rolesByUser: Record<string, Set<string>> = {};
  userRoles.forEach((ur) => {
    if (!ur.user_id || !ur.role) return;
    if (!rolesByUser[ur.user_id]) rolesByUser[ur.user_id] = new Set();
    rolesByUser[ur.user_id].add(ur.role);
  });

  const commissionsMap: Record<string, UserCommissionSummary> = {};
  profiles.forEach(p => {
    const userRoleSet = rolesByUser[p.id] || new Set();
    commissionsMap[p.id] = {
      userId: p.id,
      userName: p.full_name || p.email.split('@')[0],
      userEmail: p.email,
      isActive: p.is_active,
      isCommissionableRole: userRoleSet.has('manager') || userRoleSet.has('sales_rep'),
      leads: { count: 0, value: 0 },
      meetings: { count: 0, value: 0 },
      deals: { count: 0, revenue: 0, commission: 0, revenueTotalBonus: 0 },
      total: 0,
      details: { leadsList: [], meetingsList: [], dealsList: [] },
    };
  });

  checkoutLogs.forEach((log) => {
    const leadsCount = toNum(log.checkout_orders_achieved);
    if (!log.user_id || !commissionsMap[log.user_id] || leadsCount <= 0) return;

    const leadRule = resolveRuleForUser('lead', log.user_id);
    const isExcluded = leadRule?.excluded_user_ids?.includes(log.user_id);
    const effective = leadRule && !isExcluded ? leadRule : null;
    const perLead = effective?.fixed_amount || 0;
    const commission = leadsCount * perLead;

    commissionsMap[log.user_id].details.leadsList.push({
      id: log.id,
      date: log.log_date,
      count: leadsCount,
      client_id: log.client_id,
      commission,
    });
    if (effective) {
      commissionsMap[log.user_id].leads.count += leadsCount;
      commissionsMap[log.user_id].leads.value += commission;
    }
  });

  // Meetings — commission goes to whoever BOOKED the meeting (scheduled_by_user_id),
  // not the one who performed it. See meetings table rename history
  // (migrations 20260415115720 + 20260415180000): performer_user_id = executor; scheduled_by_user_id = booker.
  meetings.forEach((meeting) => {
    const userId = meeting.scheduled_by_user_id;
    if (!userId || !commissionsMap[userId]) return;

    const meetingRule = resolveRuleForUser('meeting', userId);
    const isExcluded = meetingRule?.excluded_user_ids?.includes(userId);
    const nonCommissionable = isNonCommissionableMeeting(meeting.status);
    const effective = meetingRule && !isExcluded && !nonCommissionable ? meetingRule : null;
    const commission = effective?.fixed_amount || 0;

    commissionsMap[userId].details.meetingsList.push({
      id: meeting.id,
      guest_company: meeting.guest_company || '',
      guest_name: meeting.guest_name || '',
      scheduled_at: meeting.scheduled_at,
      status: meeting.status,
      client_id: meeting.client_id || '',
      commission,
    });
    if (effective) {
      commissionsMap[userId].meetings.count += 1;
      commissionsMap[userId].meetings.value += commission;
    }
  });

  // Per-deal commission mirrors the Vendas tab exactly (SalesTable.tsx): it uses
  // pipedrive_deals.commission_amount when set, else falls back to 1% of the deal
  // amount. Both are in the deal's original currency and need conversion to BRL
  // for aggregation. commission_rules with activity_type='deal' are intentionally
  // NOT consulted here — the manual value (or its 1% fallback) is the single
  // source of truth, shared via @/lib/dealCommission to prevent drift.
  deals.forEach((deal) => {
    const userId = deal.assigned_sales_rep_id || emailToUserId[deal.owner_email || ''];
    if (!userId || !commissionsMap[userId]) return;

    const dealAmountOriginal = toNum(deal.amount);
    const currency = resolveDealCurrency(deal);
    const dealAmountBRL = convertToBRL(dealAmountOriginal, currency);

    const commissionOriginal = computeDealCommissionOriginal(deal.commission_amount, dealAmountOriginal);
    const dealCommission = convertToBRL(commissionOriginal, currency);

    commissionsMap[userId].details.dealsList.push({
      id: deal.id,
      title: deal.title || 'Untitled',
      amount: dealAmountBRL,
      amountOriginal: dealAmountOriginal,
      currency,
      won_date: deal.won_date || '',
      commission: dealCommission,
      client_id: deal.client_id || '',
    });
    commissionsMap[userId].deals.count += 1;
    commissionsMap[userId].deals.revenue += dealAmountBRL;
    commissionsMap[userId].deals.commission += dealCommission;
  });

  const revenueTotalRules = rules.filter(
    r => r.rule_type === 'percentage_revenue_total' && r.is_active
  );

  // Base do bônus é o revenue de TODOS os deals 'won' do período convertidos para BRL,
  // inclusive os "órfãos" (sem assigned_sales_rep_id ou owner_email correspondente a
  // um perfil) — esses não entram em commissionsMap mas devem compor a base do pool.
  const totalRevenueBRL = deals.reduce((sum, deal) => {
    const amountOriginal = toNum(deal.amount);
    const currency = resolveDealCurrency(deal);
    return sum + convertToBRL(amountOriginal, currency);
  }, 0);

  revenueTotalRules.forEach(rule => {
    if (totalRevenueBRL <= 0) return;

    let recipients: string[] = [];
    if (rule.scope === 'global') {
      recipients = Object.keys(commissionsMap);
    } else if (rule.scope === 'specific_role' && rule.target_role) {
      recipients = Object.keys(commissionsMap).filter(uid => rolesByUserId[uid]?.includes(rule.target_role!));
    } else if (rule.scope === 'specific_user') {
      if (rule.target_user_ids?.length) recipients = rule.target_user_ids;
      else if (rule.user_id) recipients = [rule.user_id];
    }
    recipients = recipients.filter(uid => !rule.excluded_user_ids?.includes(uid) && !!commissionsMap[uid]);

    const bonusPerRecipient = totalRevenueBRL * ((rule.percentage || 0) / 100);
    recipients.forEach(uid => {
      commissionsMap[uid].deals.revenueTotalBonus += bonusPerRecipient;
    });
  });

  // Round all monetary aggregates after the sums to mask floating-point drift.
  // Detail rows keep their unrounded values (used by per-currency breakdowns).
  // Users with zero commission but recorded activity stay in the list so they
  // are visible to managers (e.g. "no rule applies" cases) — see the M10 fix.
  return Object.values(commissionsMap).map(uc => ({
    ...uc,
    leads: { ...uc.leads, value: round2(uc.leads.value) },
    meetings: { ...uc.meetings, value: round2(uc.meetings.value) },
    deals: {
      ...uc.deals,
      revenue: round2(uc.deals.revenue),
      commission: round2(uc.deals.commission),
      revenueTotalBonus: round2(uc.deals.revenueTotalBonus),
    },
    total: round2(computeUserTotal(uc)),
  })).filter(uc =>
    uc.total > 0 || uc.leads.count > 0 || uc.meetings.count > 0 || uc.deals.count > 0 ||
    uc.details.leadsList.length > 0 || uc.details.meetingsList.length > 0 || uc.details.dealsList.length > 0
  );
}

export async function fetchRawCommissionData(monthStart: string, monthEnd: string): Promise<RawCommissionData> {
  const [
    { data: rulesData },
    { data: rawProfiles },
    { data: userRoles },
    { data: checkoutLogs },
    { data: meetings },
    { data: deals },
    { data: clients },
  ] = await Promise.all([
    supabase.from('commission_rules').select('*').eq('is_active', true),
    supabase.from('profiles').select('*').eq('is_approved', true),
    supabase.from('user_roles').select('*'),
    supabase.from('daily_checkin_logs').select('*').gte('log_date', monthStart).lte('log_date', monthEnd),
    supabase
      .from('meetings')
      .select('*')
      .gte('scheduled_at', `${monthStart}T00:00:00${TZ_OFFSET}`)
      .lte('scheduled_at', `${monthEnd}T23:59:59${TZ_OFFSET}`),
    supabase
      .from('pipedrive_deals')
      .select('*')
      .eq('status', 'won')
      .gte('won_date', monthStart)
      .lte('won_date', monthEnd),
    supabase.from('clients').select('*'),
  ]);

  return {
    rules: (rulesData ?? []).map(normalizeRule),
    profiles: (rawProfiles ?? []).map((profile: ProfileRow) => ({
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      is_active: normalizeIsActive(profile.is_active),
    })),
    userRoles: userRoles ?? [],
    checkoutLogs: checkoutLogs ?? [],
    meetings: meetings ?? [],
    deals: deals ?? [],
    clients: clients ?? [],
  };
}

export function useCommissionData(selectedDate: Date, effectiveUserId?: string | null): UseCommissionDataResult {
  const [isLoading, setIsLoading] = useState(true);
  const [rawData, setRawData] = useState<RawCommissionData>(EMPTY_RAW);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>(FALLBACK_EXCHANGE_RATES);
  const [usedFallbackRates, setUsedFallbackRates] = useState(true);

  useEffect(() => {
    const fetchExchangeRates = async () => {
      try {
        const [eurRes, usdRes] = await Promise.all([
          fetch('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=BRL'),
          fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL'),
        ]);
        const eurData = await eurRes.json();
        const usdData = await usdRes.json();
        const eur = eurData.rates?.BRL;
        const usd = usdData.rates?.BRL;
        if (typeof eur === 'number' && typeof usd === 'number') {
          setExchangeRates({ BRL: 1, EUR: eur, USD: usd });
          setUsedFallbackRates(false);
        }
      } catch (error) {
        console.error('Failed to fetch exchange rates, using fallback:', error);
      }
    };
    fetchExchangeRates();
  }, []);

  // fetchData depends ONLY on selectedDate. Exchange rates are NOT a dependency:
  // they feed into the downstream useMemo so a rate update does not retrigger a
  // Supabase fetch (was the source of a duplicate fetch on every page load).
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const monthStart = format(startOfMonth(selectedDate), 'yyyy-MM-dd');
      const monthEnd = format(endOfMonth(selectedDate), 'yyyy-MM-dd');

      setRawData(await fetchRawCommissionData(monthStart, monthEnd));
    } catch (error) {
      console.error('Error fetching commission data:', error);
    } finally {
      setIsLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    if (effectiveUserId) {
      fetchData();
    }
  }, [fetchData, effectiveUserId]);

  const userCommissions = useMemo(
    () => computeCommissions(rawData, exchangeRates),
    [rawData, exchangeRates],
  );

  const myCommission = useMemo(
    () => (effectiveUserId ? userCommissions.find(uc => uc.userId === effectiveUserId) ?? null : null),
    [userCommissions, effectiveUserId],
  );

  const clientNames = useMemo(() => {
    const map: Record<string, string> = {};
    rawData.clients.forEach((c) => { map[c.id] = c.name || 'Sem cliente'; });
    return map;
  }, [rawData.clients]);

  return {
    userCommissions,
    myCommission,
    isLoading,
    profiles: rawData.profiles,
    rules: rawData.rules,
    exchangeRates,
    usedFallbackRates,
    clientNames,
    refetch: fetchData,
  };
}
