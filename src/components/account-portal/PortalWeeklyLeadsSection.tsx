import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows, usePortalPipeline } from '@/hooks/useAccountPortal';

const WEEKS = 12;

interface Props {
  clientId: string;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}
function isoLocal(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T00:00:00`;
}
// Segunda-feira da semana de uma data (início de semana ISO).
function mondayOf(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = x.getDay(); // 0=dom..6=sáb
  x.setDate(x.getDate() + (day === 0 ? -6 : 1 - day));
  return x;
}

/**
 * Weekly count of new deals created (add_time) in the "New Clients" pipeline —
 * the same number as Pipedrive's "Deals added" goal chart.
 *
 * Duas correções que este gráfico já custou (não reintroduzir):
 *  1. NÃO filtra o stage "Base" nem a label "Reactivation". O filtro era de
 *     estado ATUAL aplicado a um gráfico de data de CRIAÇÃO: um deal criado na
 *     W30 e ainda parado em Base sumia da barra da W30, e voltava sozinho ao
 *     sair de Base. O Pipedrive conta todos os criados — é o número certo.
 *  2. Pagina: o PostgREST corta em 1000 linhas mesmo com .limit(10000) maior,
 *     e a janela de 12 semanas do Summit tem ~1369 deals.
 */
export default function PortalWeeklyLeadsSection({ clientId }: Props) {
  const { data: pipeline } = usePortalPipeline(clientId);
  const pipelineId = pipeline?.pipelineId ?? null;

  const firstMonday = useMemo(() => {
    const m = mondayOf(new Date());
    m.setDate(m.getDate() - (WEEKS - 1) * 7);
    return m;
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['portal-weekly-leads', clientId, pipelineId, isoLocal(firstMonday)],
    enabled: !!clientId && !!pipelineId,
    queryFn: async () => {
      const deals = await fetchAllRows<{ pipedrive_add_time: string | null }>((from, to) =>
        supabase
          .from('pipedrive_deals')
          .select('pipedrive_add_time')
          .eq('client_id', clientId)
          .eq('pipeline_id', pipelineId as string)
          .gte('pipedrive_add_time', isoLocal(firstMonday))
          .range(from, to),
      );

      // Buckets semanais
      const buckets = Array.from({ length: WEEKS }, (_, i) => {
        const start = new Date(firstMonday);
        start.setDate(start.getDate() + i * 7);
        return { start, count: 0 };
      });

      for (const d of deals) {
        if (!d.pipedrive_add_time) continue;
        const t = new Date(d.pipedrive_add_time).getTime();
        const idx = Math.floor((t - firstMonday.getTime()) / (7 * 86_400_000));
        if (idx >= 0 && idx < WEEKS) buckets[idx].count += 1;
      }

      return buckets.map((b) => ({
        week: b.start.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
        leads: b.count,
      }));
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">New leads contacted · weekly</CardTitle>
        <p className="text-xs text-muted-foreground">
          Deals added to the "New Clients" pipeline, by creation date, last {WEEKS} weeks.
        </p>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data ?? []} margin={{ top: 12, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="week" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                  formatter={(v: number) => [v, 'New leads']}
                />
                <Bar dataKey="leads" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
