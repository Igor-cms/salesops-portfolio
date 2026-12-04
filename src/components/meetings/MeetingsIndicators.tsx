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
import {
  eachWeekOfInterval,
  endOfWeek,
  format,
  startOfWeek,
  subWeeks,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { UserX } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';

interface Props {
  // Escopo por cliente herdado do filtro da página. NÃO filtra por usuário:
  // é um indicador do total de reuniões da conta, não por vendedor.
  clientId: string;
}

// Quantas semanas para tras exibir no grafico (inclui a semana atual).
const WEEKS_WINDOW = 12;

/**
 * Aba "Indicadores" das Reuniões — análises visuais.
 * Card: % de reuniões "No Show" sobre o total de cada semana (últimas 12).
 * Considera TODAS as reuniões (total), sem recorte por usuário.
 */
export default function MeetingsIndicators({ clientId }: Props) {
  // Janela fechada de semanas (segunda a domingo, como o resto do app).
  const { start, end } = useMemo(() => {
    const now = new Date();
    return {
      start: startOfWeek(subWeeks(now, WEEKS_WINDOW - 1), { weekStartsOn: 1 }),
      end: endOfWeek(now, { weekStartsOn: 1 }),
    };
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['meetings-no-show-weekly', clientId, start.toISOString()],
    queryFn: async () => {
      // Busca TODAS as reuniões da janela (com status), sem recorte por usuário,
      // para calcular o percentual de No Show sobre o total de cada semana.
      let query = supabase
        .from('meetings')
        .select('scheduled_at, status')
        .gte('scheduled_at', start.toISOString())
        .lte('scheduled_at', end.toISOString());

      if (clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }

      const { data: rows, error } = await query;
      if (error) throw error;

      // Baldes semanais zerados, do mais antigo ao mais recente.
      const buckets = eachWeekOfInterval({ start, end }, { weekStartsOn: 1 }).map((weekStart) => ({
        key: weekStart.getTime(),
        // Rótulo do eixo = início da semana; range = intervalo completo p/ tooltip.
        label: format(weekStart, 'dd/MM', { locale: ptBR }),
        range: `${format(weekStart, 'dd/MM', { locale: ptBR })} a ${format(endOfWeek(weekStart, { weekStartsOn: 1 }), 'dd/MM', { locale: ptBR })}`,
        total: 0,
        noShow: 0,
        pct: 0,
      }));
      const byKey = new Map(buckets.map((b) => [b.key, b]));

      for (const r of (rows || []) as { scheduled_at: string; status: string | null }[]) {
        if (!r.scheduled_at) continue;
        const wk = startOfWeek(new Date(r.scheduled_at), { weekStartsOn: 1 }).getTime();
        const bucket = byKey.get(wk);
        if (!bucket) continue;
        bucket.total += 1;
        if (r.status === 'no_show') bucket.noShow += 1;
      }

      // Percentual por semana (0 quando não houve reunião — evita divisão por zero).
      for (const b of buckets) {
        b.pct = b.total > 0 ? Math.round((b.noShow / b.total) * 1000) / 10 : 0;
      }

      return buckets;
    },
  });

  const totalMeetings = useMemo(() => (data ?? []).reduce((acc, b) => acc + b.total, 0), [data]);

  // Eixo Y vai só até 50% por padrão; expande para 100% apenas se alguma
  // semana superar 50% de No Show.
  const yMax = useMemo(
    () => ((data ?? []).some((b) => b.pct > 50) ? 100 : 50),
    [data],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserX className="h-4 w-4 text-destructive" />
            No Shows por semana
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            % de reuniões marcadas como "No Show" sobre o total da equipe em cada semana — últimas {WEEKS_WINDOW} semanas (por data da reunião).
          </p>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full rounded-lg" />
          ) : totalMeetings === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              Nenhuma reunião no período.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data ?? []} margin={{ top: 12, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    tickLine={false}
                    domain={[0, yMax]}
                    ticks={yMax === 50 ? [0, 10, 20, 30, 40, 50] : [0, 25, 50, 75, 100]}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    cursor={{ fill: 'hsl(var(--muted) / 0.4)' }}
                    contentStyle={{
                      background: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                    formatter={(value: number, _name, item) => [
                      `${value}%  (${item?.payload?.noShow ?? 0} de ${item?.payload?.total ?? 0})`,
                      'No Show',
                    ]}
                    labelFormatter={(label, payload) =>
                      `Semana de ${payload?.[0]?.payload?.range ?? label}`
                    }
                  />
                  <Bar dataKey="pct" name="No Show" fill="hsl(var(--chart-5))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
