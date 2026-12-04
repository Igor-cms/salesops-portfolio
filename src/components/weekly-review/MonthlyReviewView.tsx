// View MENSAL da reunião (última sexta do mês, decisão 2026-07-06):
// por conta — meta de receita do mês vs realizado, decisões estratégicas do
// planning vigente e os compromissos registrados no mês.

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TechMonthlyView } from '@/components/weekly-review/TechMonthlyView';
import { AccountMonthlyDetail } from '@/components/weekly-review/AccountMonthlyDetail';
import { formatMoney } from '@/lib/dailyMeetingStatus';
import { Compass, CheckCircle2, Circle } from 'lucide-react';

interface ClientMonth {
  clientId: string;
  name: string;
  currency: string | null;
  revenueTarget: number | null;
  revenueWon: number;
  mainObjective: string | null;
  decisions: { id: string; decision: string | null; recommendation: string | null }[];
}

interface MonthCommitment {
  id: string;
  description: string;
  owner_name: string | null;
  status: string;
  client_id: string | null;
}

function useMonthlyReview(year: number, month: number) {
  return useQuery({
    queryKey: ['monthly-review', year, month],
    queryFn: async () => {
      const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
      const nextMonth = new Date(year, month, 1).toISOString().slice(0, 10);

      const { data: clients } = await (supabase as any)
        .from('clients')
        .select('id, name, currency, pipedrive_pipeline_id')
        .eq('is_active', true)
        .order('name');

      const results: ClientMonth[] = [];
      for (const c of clients || []) {
        const [planningRes, wonRes] = await Promise.all([
          (supabase as any)
            .from('monthly_planning')
            .select('id, revenue_target, main_objective')
            .eq('client_id', c.id)
            .eq('year', year)
            .eq('month', month)
            .maybeSingle(),
          (supabase as any)
            .from('pipedrive_deals')
            .select('amount')
            .eq('client_id', c.id)
            .eq('status', 'won')
            .gte('won_time', monthStart)
            .lt('won_time', nextMonth),
        ]);
        let decisions: ClientMonth['decisions'] = [];
        if (planningRes.data?.id) {
          const { data: decs } = await (supabase as any)
            .from('monthly_decisions')
            .select('id, decision, recommendation')
            .eq('planning_id', planningRes.data.id)
            .order('sort_order');
          decisions = decs || [];
        }
        results.push({
          clientId: c.id,
          name: c.name,
          currency: c.currency,
          revenueTarget: planningRes.data?.revenue_target ?? null,
          revenueWon: (wonRes.data || []).reduce((acc: number, d: any) => acc + Number(d.amount || 0), 0),
          mainObjective: planningRes.data?.main_objective ?? null,
          decisions,
        });
      }

      const { data: commitments } = await (supabase as any)
        .from('weekly_commitments')
        .select('id, description, owner_name, status, client_id')
        .gte('week_end_date', monthStart)
        .lt('week_end_date', nextMonth)
        .order('week_end_date', { ascending: false })
        .limit(60);

      return { clients: results, commitments: (commitments || []) as MonthCommitment[] };
    },
  });
}

export function MonthlyReviewView({ monthDate }: { monthDate?: Date } = {}) {
  const anchor = monthDate ?? new Date();
  // A apresentação mensal abre no comercial; Tech entra pelo dropdown.
  const [team, setTeam] = useState<'comercial' | 'tech'>('comercial');
  const [detailClient, setDetailClient] = useState<{ id: string; name: string } | null>(null);
  const { data, isLoading } = useMonthlyReview(anchor.getFullYear(), anchor.getMonth() + 1);

  const teamSelector = (
    <Select value={team} onValueChange={(v) => setTeam(v as 'comercial' | 'tech')}>
      <SelectTrigger className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="comercial">Comercial</SelectItem>
        <SelectItem value="tech">Tech</SelectItem>
      </SelectContent>
    </Select>
  );

  if (team === 'tech') {
    return (
      <div className="flex-1 space-y-4 overflow-y-auto">
        {teamSelector}
        <TechMonthlyView monthDate={anchor} />
      </div>
    );
  }

  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;

  if (detailClient) {
    return (
      <div className="flex-1 overflow-y-auto">
        <AccountMonthlyDetail
          clientId={detailClient.id}
          clientName={detailClient.name}
          monthDate={anchor}
          onBack={() => setDetailClient(null)}
        />
      </div>
    );
  }

  const monthLabel = anchor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const clientName = (id: string | null) => data.clients.find(c => c.clientId === id)?.name || '';

  return (
    <div className="flex-1 overflow-y-auto space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {teamSelector}
        <p className="text-sm text-muted-foreground">
          Fechamento do mês — <span className="capitalize">{monthLabel}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {data.clients.map(c => {
          const pct = c.revenueTarget ? Math.round((c.revenueWon / c.revenueTarget) * 100) : null;
          return (
            <div
              key={c.clientId}
              role="button"
              tabIndex={0}
              onClick={() => setDetailClient({ id: c.clientId, name: c.name })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setDetailClient({ id: c.clientId, name: c.name });
              }}
              className="rounded-xl border bg-card p-4 space-y-3 cursor-pointer transition-colors hover:border-primary/50 hover:bg-accent/40"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-semibold">{c.name}</p>
                {pct !== null && (
                  <Badge variant={pct >= 100 ? 'default' : pct >= 70 ? 'secondary' : 'destructive'}>
                    {pct}% da meta
                  </Badge>
                )}
              </div>
              <div className="text-sm">
                <span className="font-medium tabular-nums">{formatMoney(c.revenueWon, c.currency)}</span>
                {/* Sem meta o complemento some: o valor sozinho já diz tudo. */}
                {c.revenueTarget != null && (
                  <span className="text-muted-foreground">
                    {` de ${formatMoney(c.revenueTarget, c.currency)} planejados`}
                  </span>
                )}
              </div>
              {c.revenueTarget != null && c.revenueTarget > 0 && (
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full ${pct! >= 100 ? 'bg-emerald-500' : pct! >= 70 ? 'bg-amber-400' : 'bg-red-500'}`}
                    style={{ width: `${Math.min(100, pct!)}%` }}
                  />
                </div>
              )}
              {c.mainObjective && (
                <p className="text-xs text-muted-foreground">Objetivo do mês: {c.mainObjective}</p>
              )}
              {c.decisions.length > 0 && (
                <div className="border-t pt-2 space-y-1.5">
                  <p className="text-xs font-medium flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5" />
                    Decisões estratégicas
                  </p>
                  {c.decisions.map(d => (
                    <p key={d.id} className="text-xs text-muted-foreground">• {d.decision}</p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border bg-card p-4">
        <p className="mb-2 text-base font-medium">Compromissos do mês ({data.commitments.length})</p>
        {data.commitments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum compromisso registrado no mês.</p>
        ) : (
          <div className="space-y-1.5">
            {data.commitments.map(cm => (
              <div key={cm.id} className="flex items-center gap-2 text-sm border-t pt-1.5 first:border-t-0 first:pt-0">
                {cm.status === 'done' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className={`flex-1 truncate ${cm.status === 'done' ? 'text-muted-foreground line-through' : ''}`}>
                  {cm.description}
                </span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {[cm.owner_name, clientName(cm.client_id)].filter(Boolean).join(' · ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
