// Cada pedido fechado no mês, do maior para o menor, com duas referências: o
// ticket médio real e o ticket que seria preciso para bater a meta com esses
// mesmos pedidos. É o bloco que mostra, sem discussão, que o problema é
// tamanho de pedido e não quantidade.
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { usePortalMonthOrders, useStrategyFocus } from '@/hooks/useAccountPortal';
import { formatMoneyShort } from '@/lib/portalNarrative';

interface Props {
  clientId: string;
  currency: string;
  isStaff: boolean;
}

export default function PortalOrdersSection({ clientId, currency, isStaff }: Props) {
  const { data: orders = [], isLoading } = usePortalMonthOrders(clientId);
  const { focus } = useStrategyFocus(clientId);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </CardContent>
      </Card>
    );
  }

  if (orders.length === 0 && !isStaff) return null;

  const money = (v: number) => formatMoneyShort(v, currency);
  const total = orders.reduce((s, o) => s + o.amount, 0);
  const avg = orders.length > 0 ? total / orders.length : 0;
  const revenueTarget = focus?.revenueTarget ?? null;
  // Ticket que faria estes mesmos pedidos chegarem na meta.
  const neededAvg = revenueTarget && orders.length > 0 ? revenueTarget / orders.length : null;
  const scaleMax = Math.max(avg, neededAvg ?? 0, ...orders.map((o) => o.amount)) * 1.05 || 1;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Every order placed this month</CardTitle>
        <p className="text-xs text-muted-foreground">
          {orders.length} order{orders.length !== 1 ? 's' : ''}, {money(total)} in total · average{' '}
          {money(avg)}
          {neededAvg != null && ` · ${money(neededAvg)} average would have hit the target`}
        </p>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">No orders closed this month yet.</p>
        ) : (
          <div className="space-y-2">
            {orders.map((o) => {
              const belowAvg = o.amount < avg;
              return (
                <div key={o.id} className="grid grid-cols-[minmax(0,1fr)_2fr_auto] items-center gap-3">
                  <span className="truncate text-sm" title={o.company}>
                    {o.company}
                  </span>
                  <div className="relative h-5 overflow-hidden rounded bg-muted/40">
                    <div
                      className={`h-full rounded ${belowAvg ? 'bg-amber-500/70' : 'bg-primary'}`}
                      style={{ width: `${Math.max(2, (o.amount / scaleMax) * 100)}%` }}
                    />
                    {/* Referência: ticket necessário para a meta */}
                    {neededAvg != null && neededAvg <= scaleMax && (
                      <div
                        className="absolute inset-y-0 w-px bg-red-500"
                        style={{ left: `${(neededAvg / scaleMax) * 100}%` }}
                        title={`${money(neededAvg)} needed to hit the target`}
                      />
                    )}
                  </div>
                  <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                    {money(o.amount)}
                    {o.date && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {o.date.slice(8, 10)}/{o.date.slice(5, 7)}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
            {neededAvg != null && (
              <p className="border-t pt-2.5 text-xs text-muted-foreground">
                <span className="mr-1.5 inline-block h-2 w-px bg-red-500 align-middle" />
                The red line marks {money(neededAvg)} — the average order value that would have delivered the
                target across these same customers. Bars in amber are below the current average.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
