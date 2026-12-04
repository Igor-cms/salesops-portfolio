import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { useCalculatedRates } from '@/hooks/sales-planning/useCalculatedRates';
import { useExpectedRates } from '@/hooks/sales-planning/useExpectedRates';
import { usePlanningTargets } from '@/hooks/sales-planning/usePlanningTargets';
import { useReverseCalculation, businessDaysBetween } from '@/hooks/sales-planning/useReverseCalculation';
import { Loader2, Save } from 'lucide-react';

interface Props {
  clientId: string;
  pipelineId: string;
}

function monthBounds(date: Date): { start: string; end: string; label: string } {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
    label: start.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
  };
}

export function DashboardTab({ clientId, pipelineId }: Props) {
  const period = monthBounds(new Date());
  const { data: calc, isLoading: calcLoading } = useCalculatedRates(clientId, pipelineId, '90d');
  const { data: expectedRates = [] } = useExpectedRates(clientId, pipelineId);
  const { data: target, save } = usePlanningTargets(clientId, pipelineId, period);

  const [revenueInput, setRevenueInput] = useState<string>('');
  const [aovInput, setAovInput] = useState<string>('');
  const [sensitivityDelta, setSensitivityDelta] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  // Initialize when target loads
  if (target && revenueInput === '' && aovInput === '') {
    setRevenueInput(String(target.revenue_target ?? ''));
    setAovInput(target.aov_override != null ? String(target.aov_override) : '');
  }

  const revenueTarget = parseFloat(revenueInput) || 0;
  const aovOverride = aovInput ? parseFloat(aovInput) : null;
  const aov = aovOverride ?? calc?.avg_aov ?? 0;

  const businessDays = businessDaysBetween(new Date(period.start), new Date(period.end));
  const today = new Date();
  const periodEnd = new Date(period.end);
  const remainingDays = today <= periodEnd ? businessDaysBetween(today, periodEnd) : 0;

  const expectedMap = new Map(
    expectedRates.map((e) => [`${e.from_stage_id}→${e.to_stage_id}`, e.expected_rate]),
  );

  const transitionsForReverse = (calc?.transitions ?? []).map((t) => ({
    from_stage_id: t.from_stage_id,
    from_stage_name: t.from_stage_name,
    to_stage_id: t.to_stage_id,
    to_stage_name: t.to_stage_name,
    expected_rate:
      (expectedMap.get(`${t.from_stage_id}→${t.to_stage_id}`) ?? t.calculated_rate ?? 0) +
      sensitivityDelta,
  }));

  const reverse = useReverseCalculation({
    revenueTarget,
    aov,
    transitions: transitionsForReverse,
    businessDays: remainingDays || businessDays,
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await save.mutateAsync({
        revenue_target: revenueTarget,
        aov_override: aovOverride,
      });
    } finally {
      setSaving(false);
    }
  };

  if (calcLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Carregando…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Meta do período — {period.label}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="rev">Meta de faturamento (R$)</Label>
              <Input
                id="rev"
                type="number"
                min={0}
                value={revenueInput}
                onChange={(e) => setRevenueInput(e.target.value)}
                placeholder="ex: 100000"
              />
            </div>
            <div>
              <Label htmlFor="aov">
                Ticket médio (R$){' '}
                <span className="text-xs text-muted-foreground">
                  {calc?.avg_aov ? `histórico: ${calc.avg_aov.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}` : ''}
                </span>
              </Label>
              <Input
                id="aov"
                type="number"
                min={0}
                value={aovInput}
                onChange={(e) => setAovInput(e.target.value)}
                placeholder={calc?.avg_aov ? `Auto: ${Math.round(calc.avg_aov)}` : 'AOV'}
              />
            </div>
            <div className="flex items-end">
              <Button onClick={handleSave} disabled={saving} className="w-full">
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Salvando…' : 'Salvar meta'}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm pt-2 border-t border-border">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Dias úteis no mês</div>
              <div className="font-semibold">{businessDays}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Dias úteis restantes</div>
              <div className="font-semibold">{remainingDays}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Ciclo médio</div>
              <div className="font-semibold">{calc?.avg_cycle_days?.toFixed(0) ?? '—'}d</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">AOV usado</div>
              <div className="font-semibold">
                {aov.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cálculo reverso — volume necessário por estágio</CardTitle>
        </CardHeader>
        <CardContent>
          {reverse.stages.length === 0 ? (
            <p className="text-sm text-muted-foreground">Configure meta e taxas para ver o cálculo reverso.</p>
          ) : (
            <div className="space-y-2">
              {reverse.stages.map((s, i) => (
                <div
                  key={s.stage_id + i}
                  className="flex items-center justify-between p-3 rounded-md bg-muted/30"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
                    <span className="font-medium text-sm">{s.stage_name}</span>
                  </div>
                  <div className="flex items-center gap-6 text-sm">
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Volume total</div>
                      <div className="font-semibold">{Number.isFinite(s.volume) ? Math.ceil(s.volume) : '∞'}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Diário</div>
                      <div className="font-semibold">{Number.isFinite(s.daily) ? s.daily.toFixed(1) : '—'}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Semanal</div>
                      <div className="font-semibold">{Number.isFinite(s.weekly) ? s.weekly.toFixed(0) : '—'}</div>
                    </div>
                  </div>
                </div>
              ))}
              <div className="pt-2 text-xs text-muted-foreground">
                Fechamentos necessários: <span className="font-semibold">{Math.ceil(reverse.closings)}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">E se? — sensibilidade global das taxas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-muted-foreground">
              Variação aplicada a todas as taxas esperadas: <span className="font-semibold text-foreground">
                {sensitivityDelta >= 0 ? '+' : ''}{(sensitivityDelta * 100).toFixed(1)}pp
              </span>
            </Label>
            <Button variant="ghost" size="sm" onClick={() => setSensitivityDelta(0)}>
              Resetar
            </Button>
          </div>
          <Slider
            value={[sensitivityDelta * 100]}
            min={-10}
            max={10}
            step={0.5}
            onValueChange={(v) => setSensitivityDelta(v[0] / 100)}
          />
          <p className="text-xs text-muted-foreground">
            Use o slider para simular impacto: -10pp simula queda de 10 pontos percentuais em todas as taxas; +10pp simula melhoria.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
