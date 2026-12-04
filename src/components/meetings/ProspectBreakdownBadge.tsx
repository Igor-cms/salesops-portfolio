import { useQuery } from '@tanstack/react-query';

import { fetchProspectBreakdownForRange } from '@/lib/prospectBreakdown';

// Linha compacta com a quebra de prospects do período (new / reprospect cold /
// reprospect hot). Renderiza nada quando a conta não tem dados classificáveis —
// contas sem histórico de org ficam com a quebra oculta por design.
export function ProspectBreakdownBadge({
  clientId,
  start,
  end,
  label = 'Prospects no mês',
}: {
  clientId: string;
  start: string;
  end: string;
  label?: string;
}) {
  const { data } = useQuery({
    queryKey: ['prospect-breakdown', clientId, start, end],
    queryFn: () => fetchProspectBreakdownForRange(clientId, start, end),
    staleTime: 5 * 60 * 1000,
  });
  if (!data?.classifiable) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {label}: {data.counts.new} new · {data.counts.reprospect_cold} reprospect cold · {data.counts.reprospect_hot} reprospect hot
    </p>
  );
}
