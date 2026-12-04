// Bloco de cards da apresentação por conta (usado na visão Semanal e, com o
// período do mês selecionado, no detalhamento por conta da visão Mensal).
import { CircleDollarSign, Package, TrendingUp } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import StatsCard from '@/components/dashboard/StatsCard';
import { WeekOverWeekRevenue } from '@/components/meetings/WeekOverWeekRevenue';
import { WeeklyRevenueTrend } from '@/components/weekly-review/WeeklyRevenueTrend';
import { WeeklyFunnelBreakdown } from '@/components/weekly-review/WeeklyFunnelBreakdown';
import { WeeklyNewClients } from '@/components/weekly-review/WeeklyNewClients';
import { SdrCheckoutsWeek } from '@/components/weekly-review/SdrCheckoutsWeek';
import type { WeeklyAccountData } from '@/hooks/useWeeklyAccount';
import { formatMoney, formatPct } from '@/lib/dailyMeetingStatus';

function paceTrend(actual: number, expected: number) {
  return expected > 0 ? { value: Math.round(((actual - expected) / expected) * 100) } : undefined;
}
function paceVariant(actual: number, expected: number): 'success' | 'warning' | 'primary' {
  return expected > 0 ? (actual >= expected ? 'success' : 'warning') : 'primary';
}

export function AccountReviewCards({ data }: { data: WeeklyAccountData }) {
  const money = (v: number) => formatMoney(v, data.currency ?? 'BRL');
  // O mesmo bloco serve às duas apresentações; o escopo vem do hook e decide
  // se os cards falam em semana (Semanal) ou em mês (Mensal).
  const scope = data.scope ?? 'weekly';

  return (
    <>
      <WeeklyRevenueTrend points={data.revenueTrend} fmtMoney={money} scope={scope} />

      <div className="grid gap-4 md:grid-cols-3">
        <StatsCard
          title="Receita · semana"
          value={money(data.revenue.weekRealized)}
          // Sem meta cadastrada o rodapé fica vazio: dizer "sem meta" só ocupa
          // espaço com o que a ausência do número já comunica.
          subtitle={
            data.revenue.monthTarget > 0
              ? `Meta da semana: ${money(data.revenue.weekExpected)}`
              : undefined
          }
          subtitleTooltip="Receita ganha na semana fechada (seg–sex) vs. a fatia da meta do mês pro-rata pelos dias úteis da semana."
          icon={<CircleDollarSign className="h-5 w-5" />}
          variant={paceVariant(data.revenue.weekRealized, data.revenue.weekExpected)}
          trend={paceTrend(data.revenue.weekRealized, data.revenue.weekExpected)}
        />
        <StatsCard
          title="Receita · mês"
          value={money(data.revenue.monthRealized)}
          subtitle={
            data.revenue.monthTarget > 0
              ? `Meta: ${money(data.revenue.monthTarget)} · Projeção: ${money(data.revenue.projection.projection)} (${formatPct(data.revenue.projection.projectionPct)})`
              : undefined
          }
          subtitleTooltip="Realizado do mês vs. meta. Projeção = realizado + ritmo recente × dias úteis restantes (mesma conta do Check-out Semanal)."
          icon={<TrendingUp className="h-5 w-5" />}
          variant={paceVariant(data.revenue.monthRealized, data.revenue.monthExpected)}
          trend={paceTrend(data.revenue.monthRealized, data.revenue.monthExpected)}
        />
        <StatsCard
          title="Pedidos"
          value={data.orders.monthCount}
          subtitle={
            data.orders.monthTarget != null && data.orders.monthTarget > 0
              ? `${data.orders.weekCount} na semana · Meta: ${data.orders.monthTarget} · Projeção: ${Math.round(data.orders.projection.projection)}`
              : `${data.orders.weekCount} na semana`
          }
          subtitleTooltip="Quantidade de negócios ganhos no mês (funis com meta). Meta de pedidos vem do planejamento mensal, quando cadastrada."
          icon={<Package className="h-5 w-5" />}
          variant={
            data.orders.color === 'green'
              ? 'success'
              : data.orders.color != null
                ? 'warning'
                : 'primary'
          }
        />
      </div>

      <WeeklyFunnelBreakdown clientId={data.clientId} funnels={data.funnels} fmtMoney={money} />
      {data.funnelRefs.length > 0 && (
        <Card>
          <CardContent className="pt-4">
            <WeekOverWeekRevenue
              clientId={data.clientId}
              periodStart={new Date(`${data.cycleStart}T12:00:00`)}
              periodEnd={new Date(`${data.cycleEnd}T12:00:00`)}
              funnels={data.funnelRefs}
              fmtMoney={money}
            />
          </CardContent>
        </Card>
      )}

      <WeeklyNewClients block={data.newClients} scope={scope} />

      <SdrCheckoutsWeek
        checkouts={data.checkouts}
        scope={scope}
        monthWeeks={data.monthWeeks ?? []}
      />
    </>
  );
}
