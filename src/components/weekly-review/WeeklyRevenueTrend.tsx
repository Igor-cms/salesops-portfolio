// Gráfico de linha da receita ganha por semana ISO nos últimos ~3 meses.
// Abre a Reunião Semanal por conta: a tendência antes dos números do mês.
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { RevenueTrendPoint } from '@/hooks/useWeeklyAccount';

function compactMoney(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}K`;
  return String(Math.round(v));
}

export function WeeklyRevenueTrend({
  points,
  fmtMoney,
  scope = 'weekly',
}: {
  points: RevenueTrendPoint[];
  fmtMoney: (v: number) => string;
  /** 'monthly' desenha a receita por mês do ano; 'weekly', por semana ISO. */
  scope?: 'weekly' | 'monthly';
}) {
  const isMonthly = scope === 'monthly';
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          {isMonthly ? 'Receita mensal do ano' : 'Receita · últimos 3 meses'}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {isMonthly
            ? 'Receita ganha (WON) por mês, nos funis com meta.'
            : 'Receita ganha (WON) por semana, nos funis com meta.'}
        </p>
      </CardHeader>
      <CardContent>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickLine={false}
                tickFormatter={compactMoney}
                width={48}
              />
              <Tooltip
                contentStyle={{
                  background: 'hsl(var(--popover))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelStyle={{ color: 'hsl(var(--foreground))' }}
                formatter={(v: number) => [fmtMoney(v), isMonthly ? 'Receita do mês' : 'Receita']}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
