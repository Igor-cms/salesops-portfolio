// Meta de receita do mês da conta — regra única do produto.
//
// Existem DUAS origens para essa informação, preenchidas em telas diferentes:
//
//   monthly_planning.revenue_target   um número só, a meta da conta no mês
//   pipeline_monthly_targets          uma linha por funil (New clients, CS…)
//
// Elas nunca se conversaram. O time preenche as metas por funil no
// Planejamento, e o campo único costuma ficar vazio — foi assim que a Cedar
// apareceu com meta zerada na Dashboard e em "Meta do Planejamento", enquanto
// a Reunião Diária mostrava 22.089 (que é exatamente a soma dos funis dela).
//
// A regra: o campo único é um OVERRIDE MANUAL. Vazio não quer dizer "sem
// meta", quer dizer "derive dos funis".
//
// Deliberadamente uma derivação de LEITURA, não uma gravação: se fosse
// gravado, mudar a meta de um funil deixaria o total defasado em silêncio, e
// seria impossível distinguir "somado" de "alguém digitou esse número".

/** Trata 0 como vazio: conta com meta de receita zero não existe na prática,
 *  e boa parte do código já colapsa null em 0 antes de chegar aqui. */
const vazio = (v: number | null | undefined) => !v || Number.isNaN(Number(v));

/**
 * @param planningTarget monthly_planning.revenue_target do mês (o override)
 * @param funnelTargets  revenue_target de cada pipeline_monthly_targets do
 *                       MESMO cliente e mês
 */
export function resolveMonthlyRevenueTarget(
  planningTarget: number | string | null | undefined,
  funnelTargets: Iterable<number | string | null | undefined>,
): number {
  const override = Number(planningTarget);
  if (!vazio(override)) return override;

  let soma = 0;
  for (const t of funnelTargets) soma += Number(t) || 0;
  return soma;
}

/** True quando o valor exibido veio da soma dos funis, e não do campo único.
 *  Serve para a UI explicar de onde saiu o número. */
export function isDerivedFromFunnels(
  planningTarget: number | string | null | undefined,
): boolean {
  return vazio(Number(planningTarget));
}
