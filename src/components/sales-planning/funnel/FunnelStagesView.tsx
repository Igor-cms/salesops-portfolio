import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Pencil, ArrowDown, Loader2 } from 'lucide-react';
import { useCalculatedRates, type RateWindow } from '@/hooks/sales-planning/useCalculatedRates';
import { useExpectedRates } from '@/hooks/sales-planning/useExpectedRates';
import { useClientDeals } from '@/hooks/sales-planning/useClientDeals';
import { RateBadge } from '../shared/RateBadge';
import { EditExpectedRateDialog } from './EditExpectedRateDialog';

interface Props {
  clientId: string;
  pipelineId: string;
  window: RateWindow;
}

export function FunnelStagesView({ clientId, pipelineId, window }: Props) {
  const { data: calc, isLoading: calcLoading } = useCalculatedRates(clientId, pipelineId, window);
  const { data: expected = [], upsert } = useExpectedRates(clientId, pipelineId);
  const { data: deals = [] } = useClientDeals(clientId, pipelineId);

  const [editing, setEditing] = useState<{
    fromId: string;
    toId: string;
    fromName: string;
    toName: string;
    expected: number | null;
    calculated: number | null;
  } | null>(null);

  if (calcLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Calculando taxas…
      </div>
    );
  }

  if (!calc || calc.stages.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          <p>Nenhum estágio sincronizado para esse pipeline.</p>
          <p className="text-xs mt-2">Verifique se a sync do Pipedrive já rodou para este cliente.</p>
        </CardContent>
      </Card>
    );
  }

  // contagem e valor por estágio (deals open)
  const stageStats = new Map<string, { count: number; value: number }>();
  for (const d of deals) {
    if (d.status !== 'open' || !d.stage_id) continue;
    const k = String(d.stage_id);
    const cur = stageStats.get(k) ?? { count: 0, value: 0 };
    cur.count++;
    cur.value += Number(d.amount ?? 0);
    stageStats.set(k, cur);
  }

  const expectedMap = new Map(
    expected.map((e) => [`${e.from_stage_id}→${e.to_stage_id}`, e.expected_rate]),
  );

  const partialHistory = calc.history_events_count < 50;

  return (
    <div className="space-y-3">
      {partialHistory && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          ⚠️ Histórico parcial ({calc.history_events_count} eventos · {calc.resolved_deals_count} deals resolvidos). Taxa calculada pode estar imprecisa — vá em Safras e clique "Backfill 90d".
        </div>
      )}
      {calc.stages.map((stage, idx) => {
        const stats = stageStats.get(String(stage.pipedrive_id)) ?? { count: 0, value: 0 };
        const transition = idx < calc.stages.length - 1 ? calc.transitions[idx] : null;
        const expectedRate = transition
          ? expectedMap.get(`${transition.from_stage_id}→${transition.to_stage_id}`) ?? null
          : null;

        return (
          <div key={stage.pipedrive_id}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between py-3 px-4 space-y-0">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-semibold">
                    {idx + 1}
                  </div>
                  <CardTitle className="text-base">{stage.name}</CardTitle>
                </div>
                <div className="flex items-center gap-6 text-sm">
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Deals abertos</div>
                    <div className="font-semibold">{stats.count}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Valor</div>
                    <div className="font-semibold">
                      {stats.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}
                    </div>
                  </div>
                </div>
              </CardHeader>
            </Card>

            {transition && (
              <div className="flex items-center justify-between py-2 px-4 bg-muted/30 rounded-md mx-4 my-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ArrowDown className="h-3 w-3" />
                  Conversão para próximo estágio
                </div>
                <div className="flex items-center gap-3">
                  <RateBadge expected={expectedRate} calculated={transition.calculated_rate} />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setEditing({
                        fromId: transition.from_stage_id,
                        toId: transition.to_stage_id,
                        fromName: transition.from_stage_name,
                        toName: transition.to_stage_name,
                        expected: expectedRate,
                        calculated: transition.calculated_rate,
                      })
                    }
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <Card className="bg-muted/30">
        <CardContent className="py-3 px-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Base de cálculo (deals resolvidos na janela)</span>
          <span className="font-medium">
            {calc.resolved_deals_count} deals · {calc.history_events_count} eventos · ciclo médio {calc.avg_cycle_days?.toFixed(0) ?? '—'}d
          </span>
        </CardContent>
      </Card>

      {editing && (
        <EditExpectedRateDialog
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
          fromName={editing.fromName}
          toName={editing.toName}
          currentExpected={editing.expected}
          calculated={editing.calculated}
          onSave={async (rate) => {
            await upsert.mutateAsync({
              from_stage_id: editing.fromId,
              to_stage_id: editing.toId,
              expected_rate: rate,
            });
          }}
        />
      )}
    </div>
  );
}
