// Escopa uma query de pipedrive_deals ao pipeline configurado do cliente.
// O espelho local agora contem TODOS os pipelines da conta (replica completa);
// metricas e listagens continuam restritas ao pipeline de trabalho quando o
// cliente tem um configurado.
export function scopeDealsToPipeline<Q>(
  query: Q,
  pipelineId: string | null | undefined,
): Q {
  if (!pipelineId) return query;
  // Generic frouxo de propósito: uma constraint estrutural sobre o query builder
  // do supabase-js estoura a profundidade de instanciacao de tipos (TS2589).
  return (query as unknown as { eq: (column: string, value: string) => unknown })
    .eq('pipeline_id', pipelineId) as Q;
}
