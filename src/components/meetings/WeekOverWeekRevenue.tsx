// Receita ganha (Won) semana a semana, empilhada por funil — igual ao gráfico
// "Week over week" do Pipedrive. Soma o valor dos deals ganhos cuja data de
// ganho cai em cada semana ISO do período, separando por pipeline/funil.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { eachWeekOfInterval, getISOWeek, getISOWeekYear, startOfISOWeek, endOfISOWeek, format } from 'date-fns';

import { supabase } from '@/integrations/supabase/client';

interface WonDeal {
  id: string;
  amount: number | null;
  won_time: string | null;
  won_date: string | null;
  pipeline_id: string | null;
}

// Cores fixas para casar com o gráfico do Pipedrive; ordem = base da pilha.
const FUNNEL_COLORS: { match: string; cls: string }[] = [
  { match: 'wallet', cls: 'bg-pink-400' },
  { match: 'new client', cls: 'bg-teal-700' },
  { match: 'cs', cls: 'bg-amber-200' },
  { match: 'sample', cls: 'bg-blue-400' },
  { match: 'reactivation', cls: 'bg-pink-200' },
];
const FALLBACK = ['bg-slate-400', 'bg-violet-400', 'bg-orange-400', 'bg-cyan-400'];

function colorFor(name: string, idx: number): string {
  const lc = name.trim().toLowerCase();
  const hit = FUNNEL_COLORS.find((c) => lc.includes(c.match));
  return hit ? hit.cls : FALLBACK[idx % FALLBACK.length];
}

// Ordena os funis na ordem da pilha do Pipedrive (wallet embaixo … reactivation
// no topo); desconhecidos vão para o fim.
function funnelRank(name: string): number {
  const lc = name.trim().toLowerCase();
  const i = FUNNEL_COLORS.findIndex((c) => lc.includes(c.match));
  return i === -1 ? FUNNEL_COLORS.length : i;
}

function compact(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(1)}K`;
  return String(Math.round(v));
}

export function WeekOverWeekRevenue({
  clientId,
  periodStart,
  periodEnd,
  funnels,
  fmtMoney,
}: {
  clientId: string;
  periodStart: Date;
  periodEnd: Date;
  funnels: { id: string; name: string }[];
  fmtMoney: (v: number) => string;
}) {
  const startIso = format(startOfISOWeek(periodStart), 'yyyy-MM-dd');
  const endIso = format(endOfISOWeek(periodEnd), 'yyyy-MM-dd');

  const { data: deals = [], isLoading } = useQuery({
    queryKey: ['wow-revenue', clientId, startIso, endIso],
    queryFn: async () => {
      const sel = 'id, amount, won_time, won_date, pipeline_id';
      const [byTime, byDate] = await Promise.all([
        supabase.from('pipedrive_deals').select(sel).eq('client_id', clientId).eq('status', 'won')
          .gte('won_time', `${startIso}T00:00:00`).lte('won_time', `${endIso}T23:59:59`).limit(5000),
        supabase.from('pipedrive_deals').select(sel).eq('client_id', clientId).eq('status', 'won')
          .gte('won_date', startIso).lte('won_date', endIso).limit(5000),
      ]);
      if (byTime.error) throw byTime.error;
      if (byDate.error) throw byDate.error;
      const merged = new Map<string, WonDeal>();
      for (const d of [...(byTime.data || []), ...(byDate.data || [])]) merged.set(d.id, d as WonDeal);
      return Array.from(merged.values());
    },
  });

  const chart = useMemo(() => {
    // Funis presentes, ordenados como no Pipedrive.
    const orderedFunnels = [...funnels].sort((a, b) => funnelRank(a.name) - funnelRank(b.name));
    const funnelById = new Map(orderedFunnels.map((f, i) => [f.id, { name: f.name, color: colorFor(f.name, i) }]));

    // Semanas ISO que cobrem o período (inclui semanas com 0).
    const weekStarts = eachWeekOfInterval({ start: periodStart, end: periodEnd }, { weekStartsOn: 1 });
    const weeks = weekStarts.map((d) => ({
      key: `${getISOWeekYear(d)}-W${getISOWeek(d)}`,
      label: `W${getISOWeek(d)} ${getISOWeekYear(d)}`,
      byFunnel: new Map<string, number>(),
      total: 0,
    }));
    const weekByKey = new Map(weeks.map((w) => [w.key, w]));

    for (const d of deals) {
      const when = d.won_time || d.won_date;
      if (!when) continue;
      const dt = new Date(when);
      const key = `${getISOWeekYear(dt)}-W${getISOWeek(dt)}`;
      const wk = weekByKey.get(key);
      if (!wk || !d.pipeline_id || !funnelById.has(d.pipeline_id)) continue;
      const v = Number(d.amount) || 0;
      wk.byFunnel.set(d.pipeline_id, (wk.byFunnel.get(d.pipeline_id) || 0) + v);
      wk.total += v;
    }

    const max = Math.max(1, ...weeks.map((w) => w.total));
    // Legenda só com funis que aparecem em alguma semana.
    const present = orderedFunnels.filter((f) => weeks.some((w) => (w.byFunnel.get(f.id) || 0) > 0));
    return { weeks, max, orderedFunnels, funnelById, present };
  }, [deals, funnels, periodStart, periodEnd]);

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-foreground">Week over week — receita ganha por funil</h4>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {format(periodStart, 'dd/MM')}–{format(periodEnd, 'dd/MM/yyyy')} · WON
        </p>
      </div>

      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <>
          <div className="flex items-end gap-2">
            {chart.weeks.map((w) => (
              <div key={w.key} className="flex min-w-0 flex-1 flex-col items-center">
                <span className="mb-1 text-xs font-semibold text-foreground">{w.total > 0 ? compact(w.total) : '0'}</span>
                <div className="flex h-44 w-full flex-col-reverse" title={`${w.label}: ${fmtMoney(w.total)} ganho`}>
                  {chart.orderedFunnels.map((f) => {
                    const v = w.byFunnel.get(f.id) || 0;
                    if (v <= 0) return null;
                    const meta = chart.funnelById.get(f.id)!;
                    return (
                      <div
                        key={f.id}
                        className={`w-full ${meta.color}`}
                        style={{ height: `${(v / chart.max) * 100}%` }}
                        title={`${w.label} · ${meta.name}: ${fmtMoney(v)}`}
                      />
                    );
                  })}
                </div>
                <span className="mt-1.5 text-center text-[11px] leading-tight text-muted-foreground">{w.label}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            {chart.present.map((f) => {
              const meta = chart.funnelById.get(f.id)!;
              return (
                <span key={f.id} className="flex items-center gap-1">
                  <span className={`inline-block h-2.5 w-2.5 rounded-sm ${meta.color}`} /> {meta.name}
                </span>
              );
            })}
            {chart.present.length === 0 && <span>Sem receita ganha no período.</span>}
          </div>
        </>
      )}
    </div>
  );
}
