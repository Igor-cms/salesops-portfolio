import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import type { CalculatedCohort, CalculatedStage } from '@/hooks/sales-planning/useCalculatedRates';

interface Props {
  cohorts: CalculatedCohort[];
  stages: CalculatedStage[];
  onClose: () => void;
}

export function CohortCompareView({ cohorts, stages, onClose }: Props) {
  if (cohorts.length === 0) return null;

  // Calcula taxas por estágio (reached / total_entered) por safra
  const stageRates = stages.map((s) =>
    cohorts.map((c) =>
      c.total_entered > 0 ? (c.reached_per_stage[s.pipedrive_id] ?? 0) / c.total_entered : 0,
    ),
  );

  // Média global por estágio (para colorir desvios)
  const stageAvg = stageRates.map(
    (rates) => rates.reduce((a, b) => a + b, 0) / Math.max(rates.length, 1),
  );

  const cellColor = (rate: number, avg: number): string => {
    if (avg === 0) return '';
    const delta = (rate - avg) / avg;
    if (delta > 0.1) return 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300';
    if (delta < -0.1) return 'bg-destructive/20 text-destructive';
    return '';
  };

  const cycleAvg =
    cohorts.reduce((a, c) => a + (c.avg_cycle_days ?? 0), 0) /
    Math.max(cohorts.filter((c) => c.avg_cycle_days != null).length, 1);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base">Comparação de safras ({cohorts.length})</CardTitle>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-2 font-medium text-xs uppercase tracking-wider text-muted-foreground">
                  Métrica
                </th>
                {cohorts.map((c) => (
                  <th key={c.cohort_label} className="text-right py-2 px-2 font-medium">
                    {c.cohort_label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className="py-2 px-2 text-muted-foreground">Entraram</td>
                {cohorts.map((c) => (
                  <td key={c.cohort_label} className="text-right py-2 px-2">
                    {c.total_entered}
                  </td>
                ))}
              </tr>
              <tr className="border-b">
                <td className="py-2 px-2 text-muted-foreground">Ganhos</td>
                {cohorts.map((c) => (
                  <td key={c.cohort_label} className="text-right py-2 px-2 text-emerald-500">
                    {c.won}
                  </td>
                ))}
              </tr>
              <tr className="border-b">
                <td className="py-2 px-2 text-muted-foreground">Conv. ganho</td>
                {cohorts.map((c) => (
                  <td key={c.cohort_label} className="text-right py-2 px-2">
                    {c.total_entered > 0
                      ? `${((c.won / c.total_entered) * 100).toFixed(1)}%`
                      : '—'}
                  </td>
                ))}
              </tr>
              <tr className="border-b">
                <td className="py-2 px-2 text-muted-foreground">Receita</td>
                {cohorts.map((c) => (
                  <td key={c.cohort_label} className="text-right py-2 px-2">
                    {c.revenue.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                      maximumFractionDigits: 0,
                    })}
                  </td>
                ))}
              </tr>
              <tr className="border-b">
                <td className="py-2 px-2 text-muted-foreground">
                  Ciclo médio (vs {cycleAvg.toFixed(0)}d)
                </td>
                {cohorts.map((c) => {
                  const cls =
                    c.avg_cycle_days != null
                      ? cellColor(-c.avg_cycle_days, -cycleAvg) // ciclo menor = melhor (invertido)
                      : '';
                  return (
                    <td key={c.cohort_label} className={`text-right py-2 px-2 ${cls}`}>
                      {c.avg_cycle_days?.toFixed(0) ?? '—'}d
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td colSpan={cohorts.length + 1} className="py-3 px-2 text-xs uppercase tracking-wider text-muted-foreground">
                  Alcance por estágio (% dos que entraram)
                </td>
              </tr>
              {stages.map((s, idx) => (
                <tr key={s.pipedrive_id} className="border-b">
                  <td className="py-2 px-2 text-muted-foreground">{s.name}</td>
                  {cohorts.map((c, cIdx) => {
                    const rate = stageRates[idx][cIdx];
                    const cls = cellColor(rate, stageAvg[idx]);
                    return (
                      <td key={c.cohort_label} className={`text-right py-2 px-2 ${cls}`}>
                        {(rate * 100).toFixed(0)}%
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground mt-3">
          Verde = pelo menos 10% acima da média entre safras selecionadas. Vermelho = 10% abaixo.
        </p>
      </CardContent>
    </Card>
  );
}
