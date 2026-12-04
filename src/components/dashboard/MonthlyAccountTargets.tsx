// @ts-nocheck
import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Target, CheckCircle2, DollarSign } from 'lucide-react';
import { differenceInCalendarDays, startOfMonth, endOfMonth, addMonths, subMonths, format, startOfWeek, endOfWeek, isBefore } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ClientDashboardData } from '@/hooks/useDashboardData';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import { getBusinessDaysInRange } from '@/hooks/useBusinessDays';
import { usePauseDates } from '@/hooks/usePauseDates';
import { CLIENT_CYCLE_CONFIG } from '@/lib/clientCycle';
import { resolveMonthlyRevenueTarget } from '@/lib/monthlyRevenueTarget';
import { INTERNAL_ACCOUNT_CLIENT_ID } from '@/contexts/ClientContext';

// Réplica completa: o espelho local tem TODOS os pipelines da conta.
// Busca o pipeline configurado de cada cliente para restringir as métricas.
async function fetchPipelineIdsByClient(clientIds: string[]): Promise<Record<string, string | null>> {
  const { data } = await supabase
    .from('clients')
    .select('id, pipedrive_pipeline_id')
    .in('id', clientIds);
  const map: Record<string, string | null> = {};
  (data || []).forEach(r => { map[r.id] = r.pipedrive_pipeline_id; });
  return map;
}

interface MonthlyAccountTargetsProps {
  clientsData: ClientDashboardData[]; // used only for currency
  formatCurrency: (value: number, currency?: string | null) => string;
}

function getCycleDates(cycleDay: number | null): { start: Date; end: Date } {
  const now = new Date();
  if (!cycleDay) return { start: startOfMonth(now), end: endOfMonth(now) };
  const currentDay = now.getDate();
  if (currentDay >= cycleDay) {
    const start = new Date(now.getFullYear(), now.getMonth(), cycleDay);
    const end = new Date(addMonths(start, 1).getFullYear(), addMonths(start, 1).getMonth(), cycleDay - 1);
    return { start, end };
  } else {
    const prev = subMonths(now, 1);
    const start = new Date(prev.getFullYear(), prev.getMonth(), cycleDay);
    const end = new Date(now.getFullYear(), now.getMonth(), cycleDay - 1);
    return { start, end };
  }
}

function formatDeadlineLabel(end: Date): string {
  const d = differenceInCalendarDays(end, new Date());
  if (d < 0) return 'Ciclo encerrado';
  if (d === 0) return 'Último dia';
  if (d === 1) return '1 dia restante';
  return `${d} dias restantes`;
}

function getDeadlineColor(end: Date): string {
  const d = differenceInCalendarDays(end, new Date());
  if (d <= 7) return 'text-destructive';
  if (d <= 14) return 'text-warning';
  return 'text-muted-foreground';
}

type ProgressStatus = 'achieved' | 'healthy' | 'attention' | 'late';

function getProgressStatus(
  actualPct: number,
  cycleStart: Date,
  cycleEnd: Date,
  today: Date
): { status: ProgressStatus; colorClass: string; expectedPct: number; paceRatio: number } {
  if (actualPct >= 100) {
    return { status: 'achieved', colorClass: 'bg-success', expectedPct: 100, paceRatio: Infinity };
  }

  const cycleEnded = today > cycleEnd;
  if (cycleEnded) {
    if (actualPct >= 70) return { status: 'attention', colorClass: 'bg-warning', expectedPct: 100, paceRatio: actualPct / 100 };
    return { status: 'late', colorClass: 'bg-destructive', expectedPct: 100, paceRatio: actualPct / 100 };
  }

  const businessDaysTotal = getBusinessDaysInRange(cycleStart, cycleEnd);
  const elapsedEnd = today < cycleStart ? cycleStart : today;
  const businessDaysElapsed = getBusinessDaysInRange(cycleStart, elapsedEnd);

  if (businessDaysElapsed === 0 || businessDaysTotal === 0) {
    return { status: 'healthy', colorClass: 'bg-success', expectedPct: 0, paceRatio: Infinity };
  }

  const expectedPct = (businessDaysElapsed / businessDaysTotal) * 100;
  const paceRatio = actualPct / expectedPct;

  if (paceRatio >= 0.90) return { status: 'healthy',   colorClass: 'bg-success',     expectedPct, paceRatio };
  if (paceRatio >= 0.70) return { status: 'attention', colorClass: 'bg-warning',     expectedPct, paceRatio };
  return                       { status: 'late',      colorClass: 'bg-destructive', expectedPct, paceRatio };
}

type AccountRow = ReturnType<typeof useMemo> extends never ? never : {
  id: string; name: string; cycleDay: number | null;
  start: Date; end: Date;
  current: number; target: number; remaining: number; weekTarget: number;
  percentage: number; currency: string; daysLeft: number;
  progress: ReturnType<typeof getProgressStatus>;
};

export default function MonthlyAccountTargets({ clientsData, formatCurrency }: MonthlyAccountTargetsProps) {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear  = now.getFullYear();

  const [selectedAccount, setSelectedAccount] = useState<any | null>(null);

  // As contas vêm do banco, não de uma lista fixa no código. Antes eram três
  // ids escritos à mão aqui — a Summit existia e nunca apareceu, e todo
  // cliente novo nasceria invisível neste card.
  const { data: clientRows } = useQuery({
    queryKey: ['account-targets-clients'],
    queryFn: async () => {
      const { data } = await supabase
        .from('clients')
        .select('id, name')
        .eq('is_active', true)
        .neq('id', INTERNAL_ACCOUNT_CLIENT_ID)
        .order('name');
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const clientIds = useMemo(() => (clientRows ?? []).map(c => c.id), [clientRows]);

  // O dia de virada sai de CLIENT_CYCLE_CONFIG (lib/clientCycle), a mesma fonte
  // que o resto do app usa. Manter um cycleDay próprio aqui era uma segunda
  // verdade esperando para divergir.
  const cycleDates = useMemo(
    () =>
      (clientRows ?? []).map(c => {
        const cycleDay = CLIENT_CYCLE_CONFIG[c.id] ?? null;
        return { id: c.id, name: c.name, cycleDay, ...getCycleDates(cycleDay) };
      }),
    [clientRows],
  );

  // Holidays ("Datas de Pausa") across the full span of all account cycles, so
  // the weekly-target math can discount non-working days. A superset Set is
  // fine — getBusinessDaysInRange only looks up dates inside each cycle's range.
  // Fallback para o mês corrente enquanto a lista de contas não chegou: antes a
  // lista era constante e cycleDates[0] existia sempre; agora ela começa vazia.
  const spanStart = useMemo(
    () =>
      cycleDates.length === 0
        ? startOfMonth(new Date())
        : cycleDates.reduce((min, c) => (isBefore(c.start, min) ? c.start : min), cycleDates[0].start),
    [cycleDates]
  );
  const spanEnd = useMemo(
    () =>
      cycleDates.length === 0
        ? endOfMonth(new Date())
        : cycleDates.reduce((max, c) => (isBefore(max, c.end) ? c.end : max), cycleDates[0].end),
    [cycleDates]
  );
  const { pauseDateSet } = usePauseDates(spanStart, spanEnd);

  // --- Query 1: fetch targets ---
  const { data: targets } = useQuery({
    queryKey: ['account-targets', currentYear, currentMonth, clientIds.join(',')],
    enabled: clientIds.length > 0,
    queryFn: async () => {
      // Duas origens: o campo único do planejamento e as metas por funil. Vazio
      // no primeiro significa "some os funis" — ver lib/monthlyRevenueTarget.
      const [planningRes, funnelRes] = await Promise.all([
        supabase
          .from('monthly_planning')
          .select('client_id, revenue_target')
          .in('client_id', clientIds)
          .eq('year', currentYear)
          .eq('month', currentMonth),
        supabase
          .from('pipeline_monthly_targets')
          .select('client_id, revenue_target')
          .in('client_id', clientIds)
          .eq('year', currentYear)
          .eq('month', currentMonth),
      ]);

      const funnelsByClient: Record<string, number[]> = {};
      (funnelRes.data || []).forEach(r => {
        (funnelsByClient[r.client_id] ??= []).push(Number(r.revenue_target) || 0);
      });
      const planningByClient: Record<string, number | null> = {};
      (planningRes.data || []).forEach(r => { planningByClient[r.client_id] = r.revenue_target; });

      const map: Record<string, number> = {};
      for (const id of clientIds) {
        map[id] = resolveMonthlyRevenueTarget(planningByClient[id], funnelsByClient[id] ?? []);
      }
      return map;
    },
    staleTime: 5 * 60 * 1000,
  });

  // --- Query 2: fetch actuals per cycle ---
  const { data: actuals } = useQuery({
    queryKey: ['account-actuals', cycleDates.map(c => `${c.id}-${format(c.start,'yyyy-MM-dd')}`)],
    queryFn: async () => {
      const map: Record<string, number> = {};
      const pipelineIds = await fetchPipelineIdsByClient(cycleDates.map(c => c.id));
      await Promise.all(cycleDates.map(async acc => {
        const { data } = await scopeDealsToPipeline(supabase
          .from('pipedrive_deals')
          .select('amount')
          .eq('client_id', acc.id)
          .eq('status', 'won')
          .gte('won_date', format(acc.start, 'yyyy-MM-dd'))
          .lte('won_date', format(acc.end,   'yyyy-MM-dd')), pipelineIds[acc.id]);
        const deals = data || [];
        map[acc.id] = deals.reduce((s, d) => s + (Number(d.amount) || 0), 0);
      }));
      return map;
    },
    staleTime: 5 * 60 * 1000,
  });

  // --- Query 3: deal details for selected account (dialog) ---
  const { data: dealDetails, isLoading: dealDetailsLoading } = useQuery({
    queryKey: ['account-deal-details', selectedAccount?.id, selectedAccount && format(selectedAccount.start, 'yyyy-MM-dd')],
    queryFn: async () => {
      if (!selectedAccount) return [];
      const pipelineIds = await fetchPipelineIdsByClient([selectedAccount.id]);
      const { data } = await scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('id, title, amount, organization_name, owner_email, won_date, expected_close_date, status')
        .eq('client_id', selectedAccount.id)
        .eq('status', 'won')
        .gte('won_date', format(selectedAccount.start, 'yyyy-MM-dd'))
        .lte('won_date', format(selectedAccount.end, 'yyyy-MM-dd')), pipelineIds[selectedAccount.id])
        .order('won_date', { ascending: false });
      return data || [];
    },
    enabled: !!selectedAccount,
    staleTime: 5 * 60 * 1000,
  });

  const accounts = useMemo(() => {
    const today = new Date();
    const weekStart = startOfWeek(today, { weekStartsOn: 1 });
    const weekEnd   = endOfWeek(today, { weekStartsOn: 1 });

    return cycleDates.map(acc => {
      const clientData = clientsData.find(cd => cd.client.id === acc.id);
      const daysLeft  = Math.max(0, differenceInCalendarDays(acc.end, today));

      const current   = actuals?.[acc.id] ?? 0;
      const target    = targets?.[acc.id] ?? 0;
      const remaining = Math.max(0, target - current);

      // "Meta da semana atual": distribui a meta do ciclo pelos DIAS ÚTEIS do
      // ciclo (descontando feriados/"Datas de Pausa") para obter a meta diária,
      // e multiplica pelos dias úteis da semana atual que caem dentro do ciclo.
      //   meta diária    = meta do ciclo ÷ dias úteis do ciclo
      //   meta da semana = meta diária × dias úteis da semana atual (no ciclo)
      const businessDaysInCycle = getBusinessDaysInRange(acc.start, acc.end, pauseDateSet);
      const dailyTarget = businessDaysInCycle > 0 ? target / businessDaysInCycle : 0;

      const effWeekStart = isBefore(weekStart, acc.start) ? acc.start : weekStart;
      const effWeekEnd   = isBefore(acc.end, weekEnd) ? acc.end : weekEnd;
      const businessDaysInWeek = getBusinessDaysInRange(effWeekStart, effWeekEnd, pauseDateSet);
      const weekTarget = dailyTarget * businessDaysInWeek;

      const percentage = target > 0 ? (current / target) * 100 : 0;
      const currency   = clientData?.client?.currency || 'EUR';

      const progress = target > 0
        ? getProgressStatus(percentage, acc.start, acc.end, today)
        : { status: 'late' as ProgressStatus, colorClass: 'bg-muted', expectedPct: 0, paceRatio: 0 };

      return { ...acc, current, target, remaining, weekTarget, percentage, currency, daysLeft, progress };
    });
  }, [cycleDates, actuals, targets, clientsData, pauseDateSet]);

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" />
            Meta Mensal por Conta
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* A lista de contas agora vem do banco, então há um instante sem
              nada para mostrar. Antes era constante e renderizava na hora. */}
          {accounts.length === 0 &&
            [1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
          {accounts.map((account, idx) => (
            <div key={account.id}>
              {idx > 0 && <div className="border-t border-border mb-5" />}
              <div
                className="space-y-3 cursor-pointer rounded-lg -mx-2 px-2 py-2 hover:bg-muted/40 transition-colors"
                onClick={() => setSelectedAccount(account)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-foreground">{account.name}</h3>
                    {account.progress.status === 'achieved' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Meta batida
                      </span>
                    )}
                  </div>
                  <span className={`text-xs font-medium ${getDeadlineColor(account.end)}`}>
                    {formatDeadlineLabel(account.end)}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Atual</p>
                    <p className="text-sm font-semibold text-foreground">
                      {formatCurrency(account.current, account.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Meta</p>
                    <p className="text-sm font-medium text-muted-foreground">
                      {formatCurrency(account.target, account.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Restante</p>
                    <p className="text-sm font-medium text-muted-foreground">
                      {formatCurrency(account.remaining, account.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Meta da semana atual</p>
                    <p className={`text-sm font-semibold ${account.remaining > 0 ? 'text-warning' : 'text-success'}`}>
                      {formatCurrency(account.weekTarget, account.currency)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  <div
                    className="w-full bg-muted rounded-full overflow-hidden h-2 relative"
                    title={`Esperado até hoje: ${Math.round(account.progress.expectedPct)}% · Realizado: ${Math.round(account.percentage)}%`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ease-out ${account.progress.colorClass}`}
                      style={{ width: `${Math.min(account.percentage, 100)}%` }}
                    />
                    {account.progress.expectedPct > 0 && account.progress.expectedPct < 100 && (
                      <div
                        className="absolute top-0 bottom-0 w-px bg-foreground/40"
                        style={{ left: `${account.progress.expectedPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {Math.round(account.percentage)}% completo
                      {account.progress.expectedPct > 0 && account.progress.expectedPct < 100 && (
                        <span className="ml-1 text-muted-foreground/70">
                          (esperado: {Math.round(account.progress.expectedPct)}%)
                        </span>
                      )}
                    </span>
                    {account.cycleDay && (
                      <span>Ciclo: dia {account.cycleDay} a {account.cycleDay - 1}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Deal details dialog */}
      <Dialog open={!!selectedAccount} onOpenChange={(open) => { if (!open) setSelectedAccount(null); }}>
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-primary" />
              {selectedAccount?.name} — Deals do Ciclo
              {selectedAccount && (
                <span className="text-sm font-normal text-muted-foreground ml-1">
                  ({format(selectedAccount.start, "dd/MM", { locale: ptBR })} a {format(selectedAccount.end, "dd/MM/yyyy", { locale: ptBR })})
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {dealDetailsLoading ? (
              <div className="space-y-2 pt-2">
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : dealDetails && dealDetails.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Título</TableHead>
                    <TableHead>Responsável</TableHead>
                    <TableHead>Fechamento</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dealDetails.map((deal: any) => (
                    <TableRow key={deal.id}>
                      <TableCell className="font-medium">{deal.organization_name || '—'}</TableCell>
                      <TableCell className="max-w-[200px] truncate">{deal.title || '—'}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {deal.owner_email ? deal.owner_email.split('@')[0] : '—'}
                      </TableCell>
                      <TableCell>
                        {deal.won_date
                          ? format(new Date(deal.won_date), 'dd/MM/yyyy', { locale: ptBR })
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-success">
                        {formatCurrency(deal.amount || 0, selectedAccount?.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-center text-muted-foreground py-8">
                Nenhum deal fechado neste ciclo.
              </p>
            )}

            {/* Summary footer */}
            {dealDetails && dealDetails.length > 0 && selectedAccount && (
              <div className="flex items-center justify-between border-t border-border mt-2 pt-3 px-1 pb-1">
                <span className="text-sm text-muted-foreground">
                  {dealDetails.length} deal{dealDetails.length !== 1 ? 's' : ''} fechado{dealDetails.length !== 1 ? 's' : ''}
                </span>
                <span className="text-sm font-semibold text-foreground">
                  Total: {formatCurrency(selectedAccount.current, selectedAccount.currency)}
                </span>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
