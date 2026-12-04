// @ts-nocheck
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import StatsCard from '@/components/dashboard/StatsCard';
import { DollarSign, BarChart3 } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';

interface Props {
  clientIds: string[];
  currency: string;
  title?: string;
}

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export default function YearlyProgressSection({ clientIds, currency, title = 'Progresso Anual' }: Props) {
  const year = new Date().getFullYear();
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const { data, isLoading } = useQuery({
    queryKey: ['yearly-progress', year, [...clientIds].sort().join(',')],
    queryFn: async () => {
      if (clientIds.length === 0) {
        return { total: 0, monthly: MONTH_LABELS.map((m) => ({ month: m, value: 0 })) };
      }
      let total = 0;
      const byMonth = new Array(12).fill(0);

      // Réplica completa: o espelho local tem TODOS os pipelines da conta.
      // Restringe os deals ao pipeline configurado de cada cliente (quando houver).
      const { data: clientRows } = await supabase
        .from('clients')
        .select('id, pipedrive_pipeline_id')
        .in('id', clientIds);
      const pipelineByClient = new Map((clientRows || []).map((c) => [c.id, c.pipedrive_pipeline_id]));
      const dealInScope = (d: { client_id: string; pipeline_id: string | null }) => {
        const pid = pipelineByClient.get(d.client_id);
        return !pid || d.pipeline_id === pid;
      };

      const pageSize = 1000;
      let from = 0;
      // Paginate to avoid the 1000-row default cap.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { data: rows, error } = await supabase
          .from('pipedrive_deals')
          .select('amount, won_date, client_id, pipeline_id')
          .in('client_id', clientIds)
          .eq('status', 'won')
          .gte('won_date', yearStart)
          .lte('won_date', yearEnd)
          .range(from, from + pageSize - 1);
        if (error) throw error;
        if (!rows || rows.length === 0) break;
        for (const r of rows.filter(dealInScope)) {
          const amt = Number(r.amount) || 0;
          total += amt;
          if (r.won_date) {
            const m = new Date(r.won_date + 'T12:00:00').getMonth();
            byMonth[m] += amt;
          }
        }
        if (rows.length < pageSize) break;
        from += pageSize;
      }
      return {
        total,
        monthly: MONTH_LABELS.map((m, i) => ({ month: m, value: byMonth[i] })),
      };
    },
    enabled: clientIds.length > 0,
  });

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
        <BarChart3 className="h-5 w-5 text-primary" />
        {title}
      </h2>
      <div className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <StatsCard
            title={`Receita Anual (${year})`}
            value={formatCurrency(data?.total ?? 0)}
            subtitle={`Acumulado de 01/Jan/${year} até hoje`}
            icon={<DollarSign className="h-5 w-5 text-primary" />}
            variant="primary"
          />
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receita por mês ({year})</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.monthly ?? []} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <YAxis
                      stroke="hsl(var(--muted-foreground))"
                      fontSize={12}
                      tickFormatter={(v) =>
                        v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                      }
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'hsl(var(--popover))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: 8,
                        color: 'hsl(var(--popover-foreground))',
                      }}
                      formatter={(value: number) => [formatCurrency(value), 'Receita']}
                    />
                    <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
