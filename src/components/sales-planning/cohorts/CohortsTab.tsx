import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, RefreshCw } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCalculatedRates, type CohortPeriod } from '@/hooks/sales-planning/useCalculatedRates';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { CohortCompareView } from './CohortCompareView';

interface Props {
  clientId: string;
  pipelineId: string;
}

const MAX_COMPARE = 4;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return String(error);
}

export function CohortsTab({ clientId, pipelineId }: Props) {
  const [granularity, setGranularity] = useState<CohortPeriod>('monthly');
  const [syncing, setSyncing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { data: calc, isLoading, refetch } = useCalculatedRates(clientId, pipelineId, 'all', granularity);

  const handleSync = async (fullBackfill = false) => {
    setSyncing(true);
    try {
      const { error } = await supabase.functions.invoke('sp-sync-stage-history', {
        body: {
          client_id: clientId,
          hours_back: 24 * 90,
          max_deals: 500,
          full_backfill: fullBackfill,
        },
      });
      if (error) throw error;
      toast.success('Histórico sincronizado');
      refetch();
    } catch (err: unknown) {
      toast.error('Erro ao sincronizar: ' + getErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  const toggleSelected = (label: string) => {
    setSelected((cur) => {
      if (cur.includes(label)) return cur.filter((l) => l !== label);
      if (cur.length >= MAX_COMPARE) {
        toast.error(`Máximo ${MAX_COMPARE} safras para comparar`);
        return cur;
      }
      return [...cur, label];
    });
  };

  const selectedCohorts = (calc?.cohorts ?? []).filter((c) => selected.includes(c.cohort_label));
  const partialHistory = !!calc && calc.history_events_count < 50;

  return (
    <div className="space-y-4">
      {partialHistory && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          ⚠️ Histórico parcial ({calc?.history_events_count ?? 0} eventos). Use{' '}
          <button
            className="underline font-medium"
            onClick={() => handleSync(true)}
            disabled={syncing}
          >
            backfill completo
          </button>{' '}
          para puxar 90 dias de transições direto do Pipedrive.
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Select value={granularity ?? 'monthly'} onValueChange={(v) => setGranularity(v as CohortPeriod)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="weekly">Semanal</SelectItem>
              <SelectItem value="monthly">Mensal</SelectItem>
            </SelectContent>
          </Select>
          {selected.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
              Limpar seleção ({selected.length})
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => handleSync(false)} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando…' : 'Sincronizar (24h)'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleSync(true)} disabled={syncing}>
            Backfill 90d
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Safras ({granularity === 'weekly' ? 'semanais' : 'mensais'})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center h-32 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> Calculando…
            </div>
          ) : !calc || calc.cohorts.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              <p>Sem safras disponíveis ainda.</p>
              <p className="text-xs mt-2">
                Clique em "Backfill 90d" para puxar transições do Pipedrive (pode levar até 2 minutos).
              </p>
            </div>
          ) : (
            <div className="overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"></TableHead>
                    <TableHead>Safra</TableHead>
                    <TableHead className="text-right">Entraram</TableHead>
                    <TableHead className="text-right">Ganhos</TableHead>
                    <TableHead className="text-right">Perdidos</TableHead>
                    <TableHead className="text-right">Conv. ganho</TableHead>
                    <TableHead className="text-right">Receita</TableHead>
                    <TableHead className="text-right">Ciclo médio</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {calc.cohorts.map((c) => (
                    <TableRow key={c.cohort_label}>
                      <TableCell>
                        <Checkbox
                          checked={selected.includes(c.cohort_label)}
                          onCheckedChange={() => toggleSelected(c.cohort_label)}
                        />
                      </TableCell>
                      <TableCell className="font-medium">{c.cohort_label}</TableCell>
                      <TableCell className="text-right">{c.total_entered}</TableCell>
                      <TableCell className="text-right text-emerald-500">{c.won}</TableCell>
                      <TableCell className="text-right text-destructive">{c.lost}</TableCell>
                      <TableCell className="text-right">
                        {c.total_entered > 0 ? `${((c.won / c.total_entered) * 100).toFixed(1)}%` : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        {c.revenue.toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                          maximumFractionDigits: 0,
                        })}
                      </TableCell>
                      <TableCell className="text-right">{c.avg_cycle_days?.toFixed(0) ?? '—'}d</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedCohorts.length >= 2 && calc && (
        <CohortCompareView
          cohorts={selectedCohorts}
          stages={calc.stages}
          onClose={() => setSelected([])}
        />
      )}
    </div>
  );
}
