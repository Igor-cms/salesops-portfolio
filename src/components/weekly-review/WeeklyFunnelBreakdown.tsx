// Quebra por funil da Reunião Semanal por conta: mesma leitura da tabela
// "Funis · mês" do Check-out Semanal, mas cada funil expande num dropdown com
// (a) os pedidos ganhos na semana e (b) o plano de ação do funil
// (funnel_activities), mostrando o que foi cumprido ou não.
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FunnelActivities } from '@/components/meetings/FunnelActivities';
import { formatPct } from '@/lib/dailyMeetingStatus';
import { STATUS_DOT } from '@/components/daily-meeting/statusVisuals';
import type { AccountFunnelVM } from '@/hooks/useWeeklyAccount';

const PCT_COLOR = { green: 'text-emerald-700', yellow: 'text-amber-700', red: 'text-red-700' };

export function WeeklyFunnelBreakdown({
  clientId,
  funnels,
  fmtMoney,
}: {
  clientId: string;
  funnels: AccountFunnelVM[];
  fmtMoney: (v: number) => string;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Quebra por funil · mês</CardTitle>
        <p className="text-xs text-muted-foreground">
          Clique num funil para ver os pedidos da semana e as atividades do plano de ação.
        </p>
      </CardHeader>
      <CardContent className="space-y-1">
        {/* Cabeçalho das colunas */}
        <div className="grid grid-cols-[minmax(0,2fr)_repeat(6,minmax(0,1fr))_auto] items-center gap-2 px-2 text-xs text-muted-foreground">
          <span>Funil</span>
          <span className="text-right">Meta</span>
          <span className="text-right">Realizado</span>
          <span className="text-right">Esperado</span>
          <span className="text-right">Gap</span>
          <span className="text-right">Projeção</span>
          <span className="text-right">Semana</span>
          <span className="w-4" />
        </div>

        {funnels.map((f) => {
          const isOpen = open.has(f.pipelineId);
          return (
            <div key={f.pipelineId} className="rounded-lg border">
              <button
                type="button"
                onClick={() => toggle(f.pipelineId)}
                className="grid w-full grid-cols-[minmax(0,2fr)_repeat(6,minmax(0,1fr))_auto] items-center gap-2 px-2 py-2.5 text-left text-sm hover:bg-muted/50"
              >
                <span className="truncate font-semibold">
                  <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[f.color]}`} />
                  {f.name}
                </span>
                <span className="text-right tabular-nums">{fmtMoney(f.monthTarget)}</span>
                <span className="text-right tabular-nums">{fmtMoney(f.realized)}</span>
                <span className="text-right tabular-nums">{fmtMoney(f.expected)}</span>
                <span
                  className={`text-right font-semibold tabular-nums ${
                    f.gap > 0 ? 'text-red-700' : f.gap < 0 ? 'text-emerald-700' : 'text-muted-foreground'
                  }`}
                >
                  {f.gap > 0 ? fmtMoney(f.gap) : f.gap < 0 ? `+${fmtMoney(-f.gap)}` : '—'}
                </span>
                <span className={`text-right font-semibold tabular-nums ${PCT_COLOR[f.color]}`}>
                  {fmtMoney(f.projection.projection)} ({formatPct(f.projection.projectionPct)})
                </span>
                <span className="text-right tabular-nums">
                  {fmtMoney(f.weekRealized)}
                  <span className="text-xs text-muted-foreground"> · {f.weekOrders.length} ped.</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </button>

              {isOpen && (
                <div className="grid gap-4 border-t bg-muted/20 p-3 lg:grid-cols-2">
                  {/* Pedidos da semana */}
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-foreground">
                      Pedidos da semana ({f.weekOrders.length})
                    </h4>
                    {f.weekOrders.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhum pedido ganho nesta semana.</p>
                    ) : (
                      <div className="space-y-1">
                        {f.weekOrders.map((o) => (
                          <div
                            key={o.id}
                            className="flex items-center justify-between rounded-md border bg-card px-3 py-1.5 text-sm"
                          >
                            <span className="min-w-0 truncate" title={o.title}>
                              {o.title}
                            </span>
                            <span className="ml-3 shrink-0 tabular-nums text-muted-foreground">
                              {o.wonDate.slice(8, 10)}/{o.wonDate.slice(5, 7)} ·{' '}
                              <span className="font-semibold text-foreground">{fmtMoney(o.amount)}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Plano de ação do funil (cumprido ou não) */}
                  <FunnelActivities clientId={clientId} pipelineId={f.pipelineId} />
                </div>
              )}
            </div>
          );
        })}

        {funnels.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Sem metas de funil cadastradas para o mês (pipeline_monthly_targets).
          </p>
        )}
      </CardContent>
    </Card>
  );
}
