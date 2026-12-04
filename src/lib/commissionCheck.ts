// Regras de quando a comissão de um mês pode ser confirmada.
//
// Duas telas dependem disto: a confirmação da própria pessoa em Comissões e os
// vistos que o Financeiro enxerga em Pagamentos. Ficam aqui para não divergirem.
import { endOfMonth, startOfMonth } from 'date-fns';

/**
 * Primeira competência que passa pelo fluxo de confirmação.
 *
 * Tudo anterior a julho/2026 é histórico: foi pago e conferido fora da
 * plataforma. Esses meses aparecem como confirmados e não pedem visto de
 * ninguém — o alternativo seria gravar milhares de linhas dizendo que as
 * pessoas confirmaram telas que nunca viram.
 */
export const COMMISSION_CHECK_START = new Date(2026, 6, 1); // julho/2026

/** Competência anterior ao início do fluxo: exibida como resolvida. */
export function isLegacyCommissionMonth(month: Date): boolean {
  return startOfMonth(month) < COMMISSION_CHECK_START;
}

/**
 * O mês já acabou?
 *
 * Só se confirma comissão de mês fechado: no meio do mês os valores ainda
 * mudam a cada lead validado, e confirmar o que ainda vai crescer não diz nada.
 */
export function isCommissionMonthClosed(month: Date, now: Date = new Date()): boolean {
  return endOfMonth(month) < now;
}

/** Pode pedir o visto da pessoa nesta competência? */
export function canEmployeeConfirm(month: Date, now: Date = new Date()): boolean {
  return !isLegacyCommissionMonth(month) && isCommissionMonthClosed(month, now);
}
