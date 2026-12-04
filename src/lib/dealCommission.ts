// Single source of truth for per-deal commission display value.
// MUST stay in sync between SalesTable, Commissions, CSV export, etc.
// Returns the commission in the deal's ORIGINAL currency (no FX conversion).
export function computeDealCommissionOriginal(
  commissionAmount: number | null | undefined,
  dealAmount: number | null | undefined,
): number {
  if (commissionAmount != null) return Number(commissionAmount);
  return dealAmount ? dealAmount * 0.01 : 0;
}
