import type { DealDetail } from '@/hooks/useCommissionData';

const CURRENCY_SYMBOLS: Record<string, string> = {
  BRL: 'R$',
  USD: '$',
  EUR: '€',
};

export function formatCurrency(value: number, currency: string = 'BRL'): string {
  const locale = currency === 'BRL' ? 'pt-BR' : currency === 'EUR' ? 'de-DE' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  const symbol = CURRENCY_SYMBOLS[currency] || currency;
  return `${symbol} ${formatted}`;
}

export function formatOriginalCurrency(value: number, currency: string): string {
  const currencyCode = ['BRL', 'EUR', 'USD'].includes(currency) ? currency : 'BRL';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: currencyCode,
  }).format(value);
}

export interface CurrencyBreakdownEntry {
  count: number;
  totalOriginal: number;
  commission: number;
}

/**
 * Groups deals by their original currency, summing the real per-deal commission
 * (already calculated from the rule in the hook) — no "effective rate" inference.
 */
export function breakdownByCurrency(dealsList: DealDetail[]): Record<string, CurrencyBreakdownEntry> {
  const breakdown: Record<string, CurrencyBreakdownEntry> = {};
  dealsList.forEach(deal => {
    if (!breakdown[deal.currency]) {
      breakdown[deal.currency] = { count: 0, totalOriginal: 0, commission: 0 };
    }
    breakdown[deal.currency].count += 1;
    breakdown[deal.currency].totalOriginal += deal.amountOriginal;
    breakdown[deal.currency].commission += deal.commission;
  });
  return breakdown;
}

export const MEETING_STATUS_LABEL: Record<string, string> = {
  completed: 'Concluída',
  scheduled: 'Agendada',
  no_show: 'No Show',
  sales_rep_missed: 'Vendedor faltou',
  rescheduled: 'Remarcada',
  cancelled: 'Cancelada',
};
