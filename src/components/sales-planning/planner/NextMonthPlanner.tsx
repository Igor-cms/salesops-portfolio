// Estruturador de metas (Fase 3 da simplificação, decisão do Demo Person):
// projeta a receita do PRÓXIMO mês de baixo pra cima — deals ABERTOS do funil
// × probabilidade de ganho da etapa (taxas realizadas da janela, com fallback
// nas esperadas) — e grava a projeção como meta do funil no mês seguinte.
// Nada de extrapolação: é a receita esperada do pipeline existente.

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Target, Loader2, AlertTriangle, ArrowRight } from 'lucide-react';
import { useClientDeals } from '@/hooks/sales-planning/useClientDeals';
import { useCalculatedRates, type RateWindow } from '@/hooks/sales-planning/useCalculatedRates';
import { useExpectedRates } from '@/hooks/sales-planning/useExpectedRates';

interface Props {
  clientId: string;
  pipelineId: string;
  window: RateWindow;
  currency: string | null;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function NextMonthPlanner({ clientId, pipelineId, window: rateWindow, currency }: Props) {
  const { effectiveIsManager } = useAuth();
  const qc = useQueryClient();
  const [savingFunnel, setSavingFunnel] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);

  const { data: deals, isLoading: dealsLoading } = useClientDeals(clientId, pipelineId);
  const { data: rates, isLoading: ratesLoading } = useCalculatedRates(clientId, pipelineId, rateWindow);
  const { data: expectedRates } = useExpectedRates(clientId, pipelineId);

  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextYear = next.getFullYear();
  const nextMonth = next.getMonth() + 1;
  const nextMonthEnd = new Date(nextYear, nextMonth, 0).toISOString().slice(0, 10);
  const nextLabel = `${MONTHS[nextMonth - 1]} de ${nextYear}`;

  // Metas já registradas pro próximo mês (funil + conta) — contexto e destino
  const { data: nextTargets, refetch: refetchTargets } = useQuery({
    queryKey: ['next-month-targets', clientId, nextYear, nextMonth],
    queryFn: async () => {
      const [funnelRes, planningRes] = await Promise.all([
        (supabase as any)
          .from('pipeline_monthly_targets')
          .select('pipeline_pipedrive_id, revenue_target')
          .eq('client_id', clientId)
          .eq('year', nextYear)
          .eq('month', nextMonth),
        (supabase as any)
          .from('monthly_planning')
          .select('id, revenue_target')
          .eq('client_id', clientId)
          .eq('year', nextYear)
          .eq('month', nextMonth)
          .maybeSingle(),
      ]);
      return {
        funnelTargets: funnelRes.data || [],
        planning: planningRes.data ?? null,
      };
    },
  });

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currency || 'EUR', maximumFractionDigits: 0 }).format(v);

  // ---- Projeção bottom-up ----
  const projection = useMemo(() => {
    if (!deals || !rates?.stages?.length) return null;
    const stages = [...rates.stages].sort((a, b) => a.stage_order - b.stage_order);
    const idxByStage = new Map(stages.map((s, i) => [String(s.pipedrive_id), i]));

    // taxa de cada transição adjacente: realizada > esperada > 1 (com aviso)
    const missing: string[] = [];
    const stepRates: number[] = [];
    for (let i = 0; i < stages.length - 1; i++) {
      const t = rates.transitions.find(
        tr => tr.from_stage_id === String(stages[i].pipedrive_id) && tr.to_stage_id === String(stages[i + 1].pipedrive_id),
      );
      const exp = expectedRates?.find(
        er => er.from_stage_id === String(stages[i].pipedrive_id) && er.to_stage_id === String(stages[i + 1].pipedrive_id),
      );
      const rate = t?.calculated_rate ?? (exp ? exp.expected_rate : null);
      if (rate == null) {
        missing.push(`${stages[i].name} → ${stages[i + 1].name}`);
        stepRates.push(1);
      } else {
        stepRates.push(rate);
      }
    }

    // P(win | última etapa): ganhos ÷ resolvidos que alcançaram a última etapa
    const lastTransition = rates.transitions[rates.transitions.length - 1];
    const reachedLast = lastTransition?.reached_to ?? 0;
    const winFromLast = reachedLast > 0 ? Math.min(1, rates.won_deals_count / reachedLast) : 1;
    if (reachedLast === 0) missing.push(`${stages[stages.length - 1]?.name} → ganho`);

    // P(win | etapa k) = Π taxas de k até o fim × P(win|última)
    const pWinByIdx: number[] = stages.map((_, k) => {
      let p = winFromLast;
      for (let i = k; i < stepRates.length; i++) p *= stepRates[i];
      return p;
    });

    const open = deals.filter(d => d.status === 'open');
    const rows = stages.map((s, k) => {
      const stageDeals = open.filter(d => String(d.stage_id) === String(s.pipedrive_id));
      const sum = stageDeals.reduce((acc, d) => acc + Number(d.amount || 0), 0);
      const closingNext = stageDeals.filter(d => d.expected_close_date && d.expected_close_date <= nextMonthEnd);
      const sumClosing = closingNext.reduce((acc, d) => acc + Number(d.amount || 0), 0);
      return {
        stageId: String(s.pipedrive_id),
        name: s.name,
        count: stageDeals.length,
        sum,
        pWin: pWinByIdx[k],
        expected: sum * pWinByIdx[k],
        expectedClosingNext: sumClosing * pWinByIdx[k],
        closingCount: closingNext.length,
      };
    });

    const noAmount = open.filter(d => !d.amount).length;
    return {
      rows,
      totalExpected: rows.reduce((a, r) => a + r.expected, 0),
      totalClosingNext: rows.reduce((a, r) => a + r.expectedClosingNext, 0),
      openCount: open.length,
      noAmount,
      missing,
    };
  }, [deals, rates, expectedRates, nextMonthEnd]);

  const saveFunnelTarget = async (value: number) => {
    setSavingFunnel(true);
    try {
      const { error } = await (supabase as any).from('pipeline_monthly_targets').upsert(
        {
          client_id: clientId,
          pipeline_pipedrive_id: pipelineId,
          year: nextYear,
          month: nextMonth,
          revenue_target: Math.round(value),
        },
        { onConflict: 'client_id,pipeline_pipedrive_id,month,year' },
      );
      if (error) throw error;
      toast.success(`Meta do funil de ${nextLabel} definida: ${fmt(Math.round(value))}`);
      refetchTargets();
    } catch {
      toast.error('Erro ao salvar a meta do funil');
    } finally {
      setSavingFunnel(false);
    }
  };

  // Meta da conta = soma das metas de funil já registradas pro próximo mês
  const saveAccountTarget = async () => {
    setSavingAccount(true);
    try {
      const { data: allFunnels, error: fetchError } = await (supabase as any)
        .from('pipeline_monthly_targets')
        .select('revenue_target')
        .eq('client_id', clientId)
        .eq('year', nextYear)
        .eq('month', nextMonth);
      if (fetchError) throw fetchError;
      const total = (allFunnels || []).reduce((a: number, r: any) => a + Number(r.revenue_target || 0), 0);
      const { error } = await (supabase as any).from('monthly_planning').upsert(
        { client_id: clientId, year: nextYear, month: nextMonth, revenue_target: total },
        { onConflict: 'client_id,year,month' },
      );
      if (error) throw error;
      toast.success(`Meta da conta de ${nextLabel}: ${fmt(total)} (soma dos funis)`);
      refetchTargets();
      qc.invalidateQueries({ queryKey: ['metas-planejamento'] });
    } catch {
      toast.error('Erro ao atualizar a meta da conta');
    } finally {
      setSavingAccount(false);
    }
  };

  if (dealsLoading || ratesLoading) return <Skeleton className="h-64 w-full" />;
  if (!projection) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Sem dados de taxas para este funil ainda (rode uma janela maior ou confira o histórico de etapas).
        </CardContent>
      </Card>
    );
  }

  const funnelTargetExisting = nextTargets?.funnelTargets.find(
    (t: any) => t.pipeline_pipedrive_id === pipelineId,
  )?.revenue_target;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Target className="h-4 w-4" />
            Receita esperada do funil — base para a meta de {nextLabel}
          </CardTitle>
          <CardDescription>
            Deals abertos × probabilidade de ganho por etapa (taxas realizadas da janela selecionada,
            com fallback nas esperadas). Não é extrapolação: é o pipeline existente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5">Etapa</th>
                <th className="py-1.5 text-right">Deals</th>
                <th className="py-1.5 text-right">Valor aberto</th>
                <th className="py-1.5 text-right">P(ganho)</th>
                <th className="py-1.5 text-right">Receita esperada</th>
              </tr>
            </thead>
            <tbody>
              {projection.rows.map(r => (
                <tr key={r.stageId} className="border-b last:border-b-0">
                  <td className="py-1.5">{r.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.count}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmt(r.sum)}</td>
                  <td className="py-1.5 text-right tabular-nums">{Math.round(r.pWin * 100)}%</td>
                  <td className="py-1.5 text-right tabular-nums font-medium">{fmt(r.expected)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2">
                <td className="py-2 font-semibold">Total ({projection.openCount} deals abertos)</td>
                <td colSpan={3} />
                <td className="py-2 text-right font-bold tabular-nums text-lg">{fmt(projection.totalExpected)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <span>
              Com fechamento previsto até o fim de {MONTHS[nextMonth - 1]}:{' '}
              <span className="font-medium text-foreground">{fmt(projection.totalClosingNext)}</span>
            </span>
            {projection.noAmount > 0 && (
              <span>{projection.noAmount} deal(s) sem valor não entram na projeção</span>
            )}
          </div>

          {projection.missing.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span>
                Sem taxa (realizada ou esperada) para: {projection.missing.join('; ')}. Essas transições
                entraram como 100% — defina as taxas esperadas na aba Funil para uma projeção fiel.
              </span>
            </div>
          )}

          {effectiveIsManager && (
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button size="sm" onClick={() => saveFunnelTarget(projection.totalExpected)} disabled={savingFunnel}>
                {savingFunnel ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Target className="h-4 w-4 mr-2" />}
                Usar {fmt(Math.round(projection.totalExpected))} como meta do funil em {MONTHS[nextMonth - 1]}
              </Button>
              {funnelTargetExisting != null && (
                <Badge variant="outline">meta atual do funil: {fmt(Number(funnelTargetExisting))}</Badge>
              )}
              <Button size="sm" variant="outline" onClick={saveAccountTarget} disabled={savingAccount}>
                {savingAccount ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                Meta da conta = soma dos funis de {MONTHS[nextMonth - 1]}
              </Button>
              {nextTargets?.planning?.revenue_target != null && (
                <Badge variant="outline">meta atual da conta: {fmt(Number(nextTargets.planning.revenue_target))}</Badge>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
