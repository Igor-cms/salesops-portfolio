// Funil no mesmo modelo do Pipedrive: filtra deals por janela na ÚLTIMA mudança
// de etapa (pipedrive_stage_change_time) + status, e mostra, por etapa, quantos
// deals ALCANÇARAM aquela etapa ou além ("Reached stage", amarelo) e quantos
// foram ganhos ("Won", verde). Conversão entre etapas = passa/entrou. Win rate =
// ganhos / alcançaram a 1ª etapa. Não usa histórico (sp_stage_history): a etapa
// mais avançada de cada deal é a etapa atual (ganho ⇒ passou por todas).
// Cada filtro e cada barra tem hover (title) explicando o cálculo.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';

import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface FunnelStageDef {
  id: string;
  name: string;
  leadTime: number | null; // dias médios etapa→ganho (3m), só exibição
  // Receita esperada desta etapa (deals abertos × conversão × AOV), bucketizada
  // pelo lead time no mês atual / próximo mês.
  expectedThisMonth?: number;
  expectedNextMonth?: number;
}

type Preset = 'week' | 'month' | '3m' | 'custom';
type StatusKey = 'won' | 'lost' | 'open';

const STATUS_LABEL: Record<StatusKey, string> = { won: 'Won', lost: 'Lost', open: 'Open' };
const ALL_STATUS: StatusKey[] = ['won', 'lost', 'open'];

function pct(n: number | null): string {
  if (n == null || !isFinite(n)) return '—';
  return `${Math.round(n * 100)}%`;
}

// Limites locais (sem deslocar p/ UTC) — comparados contra a timestamp do banco.
function isoStart(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T00:00:00`;
}
function isoEnd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T23:59:59`;
}
function fmtDay(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

interface FunnelDeal {
  pipedrive_id: string;
  stage_id: string | null;
  status: string | null;
  amount: number | null;
  title: string | null;
  organization_name: string | null;
  label: string | null;
  stage: string | null;
}

export function PipedriveFunnel({
  clientId,
  pipelineId,
  stages,
  fmtMoney,
  en = false,
  cohortByCreation = false,
}: {
  clientId: string;
  pipelineId: string | null;
  stages: FunnelStageDef[];
  fmtMoney?: (v: number) => string;
  en?: boolean; // English labels for the client-facing portal (default: Portuguese)
  // Funil de COORTE: a população é a dos deals CRIADOS na janela (add_time),
  // excluindo a label "Reactivation" (e "Base" já sai pelo mapa de etapas).
  // Assim a 1ª etapa = todos os new prospects do período (= card "New prospects"),
  // e cada barra mostra até onde essa coorte chegou. Default (false) mantém o
  // modelo "atividade na janela" (por última mudança de etapa) da página interna.
  cohortByCreation?: boolean;
}) {
  const [preset, setPreset] = useState<Preset>('month');
  const [offset, setOffset] = useState(0); // navega meses/semanas (0 = atual)
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [statuses, setStatuses] = useState<StatusKey[]>(ALL_STATUS);

  // Janela [start, end] + rótulo, conforme preset/offset.
  const window = useMemo(() => {
    const now = new Date();
    if (preset === 'custom') {
      const label = customStart && customEnd ? `${customStart} → ${customEnd}` : 'Defina o período';
      return {
        start: customStart ? `${customStart}T00:00:00` : null,
        end: customEnd ? `${customEnd}T23:59:59` : null,
        label,
        navigable: false,
      };
    }
    if (preset === '3m') {
      const start = new Date(now);
      start.setMonth(start.getMonth() - 3);
      return { start: isoStart(start), end: isoEnd(now), label: 'Últimos 3 meses', navigable: false };
    }
    if (preset === 'week') {
      const base = new Date(now);
      const day = base.getDay(); // 0=dom..6=sáb
      const toMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(base);
      monday.setDate(base.getDate() + toMonday + offset * 7);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { start: isoStart(monday), end: isoEnd(sunday), label: `${fmtDay(monday)} – ${fmtDay(sunday)}`, navigable: true };
    }
    // month
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
    const label = first.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' });
    return { start: isoStart(first), end: isoEnd(last), label, navigable: true };
  }, [preset, offset, customStart, customEnd]);

  const { data: deals = [], isLoading } = useQuery({
    queryKey: ['pipedrive-funnel', clientId, pipelineId, window.start, window.end, statuses.join(','), cohortByCreation],
    enabled: !!pipelineId && !!window.start && !!window.end && statuses.length > 0,
    queryFn: async () => {
      const out: FunnelDeal[] = [];
      const s = window.start as string;
      const e = window.end as string;
      for (let page = 0; page < 50; page++) {
        const from = page * 1000;
        const to = from + 999;
        let qb = supabase
          .from('pipedrive_deals')
          .select('pipedrive_id, stage_id, status, amount, title, organization_name, label, stage')
          .eq('client_id', clientId)
          .eq('pipeline_id', pipelineId as string)
          .in('status', statuses);
        if (cohortByCreation) {
          // Coorte: deals criados na janela (a label "Reactivation" é filtrada abaixo).
          qb = qb.gte('pipedrive_add_time', s).lte('pipedrive_add_time', e);
        } else {
          qb = qb.gte('pipedrive_stage_change_time', s).lte('pipedrive_stage_change_time', e);
        }
        const { data, error } = await qb.order('pipedrive_id', { ascending: true }).range(from, to);
        if (error) throw error;
        out.push(...((data || []) as FunnelDeal[]));
        if (!data || data.length < 1000) break;
      }
      // Coorte: exclui Base e a label "Reactivation" (igual ao card New prospects).
      return cohortByCreation
        ? out.filter(
            (d) =>
              (d.stage ?? '').trim().toLowerCase() !== 'base' &&
              !(d.label ?? '').toLowerCase().includes('reactivation'),
          )
        : out;
    },
  });

  const calc = useMemo(() => {
    const orderById = new Map(stages.map((s, i) => [s.id, i]));
    const lastIdx = stages.length - 1;
    const reachedIdx = (d: FunnelDeal) => {
      if (d.status === 'won') return lastIdx; // ganho passou por todas as etapas
      const idx = d.stage_id ? orderById.get(d.stage_id) : undefined;
      return idx == null ? -1 : idx;
    };
    const reached = stages.map((_, i) => deals.filter((d) => reachedIdx(d) >= i).length);
    const wonCount = deals.filter((d) => d.status === 'won').length;
    const winRate = reached[0] > 0 ? wonCount / reached[0] : null;
    const dealsPerWin = winRate && winRate > 0 ? Math.round(1 / winRate) : null;
    return { reached, wonCount, winRate, dealsPerWin, lastIdx };
  }, [deals, stages]);

  const max = Math.max(1, ...calc.reached, calc.wonCount);
  const toggleStatus = (s: StatusKey) =>
    setStatuses((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const winRateHint = `Win rate = ganhos ÷ deals que alcançaram a 1ª etapa = ${calc.wonCount}/${calc.reached[0] ?? 0} = ${pct(calc.winRate)}.${calc.dealsPerWin ? ` Em média, ${calc.dealsPerWin} deals precisam entrar no funil para ganhar 1.` : ''}`;

  return (
    <div className="space-y-3">
      {/* Barra de filtros — modelo Pipedrive: janela na última mudança de etapa + status */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex items-center gap-1 rounded-md border border-border bg-muted/20 px-1 py-0.5"
          title="Status do deal incluído no funil — equivale ao filtro 'Status is any of' do Pipedrive. Clique para incluir/excluir."
        >
          {ALL_STATUS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => toggleStatus(s)}
              className={
                'rounded px-2 py-0.5 text-xs font-medium transition ' +
                (statuses.includes(s)
                  ? s === 'won'
                    ? 'bg-emerald-500/20 text-emerald-600'
                    : s === 'lost'
                      ? 'bg-red-500/20 text-red-600'
                      : 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:bg-muted')
              }
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>

        <Select value={preset} onValueChange={(v) => { setPreset(v as Preset); setOffset(0); }}>
          <SelectTrigger
            className="h-8 w-[150px]"
            title="Janela de tempo aplicada sobre a ÚLTIMA mudança de etapa do deal (pipedrive_stage_change_time) — igual ao filtro 'Last stage change is …' do Pipedrive."
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="week">{en ? 'This week' : 'Esta semana'}</SelectItem>
            <SelectItem value="month">{en ? 'Month' : 'Mês'}</SelectItem>
            <SelectItem value="3m">{en ? 'Last 3 months' : 'Últimos 3 meses'}</SelectItem>
            <SelectItem value="custom">{en ? 'Custom' : 'Personalizado'}</SelectItem>
          </SelectContent>
        </Select>

        {preset === 'custom' ? (
          <div className="flex items-center gap-1">
            <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="h-8 w-[140px]" />
            <span className="text-muted-foreground">→</span>
            <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="h-8 w-[140px]" />
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {window.navigable && (
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setOffset((o) => o - 1)} title="Período anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )}
            <span className="min-w-[120px] text-center text-sm font-medium capitalize text-foreground" title={`Período: ${window.start?.slice(0, 10)} a ${window.end?.slice(0, 10)} (filtra a última mudança de etapa).`}>
              {window.label}
            </span>
            {window.navigable && (
              <Button variant="outline" size="icon" className="h-8 w-8" disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} title="Próximo período">
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Cabeçalho win rate */}
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold text-foreground">
          Win rate: {pct(calc.winRate)}
        </p>
        {calc.dealsPerWin != null && (
          <p className="text-xs text-muted-foreground">
            {en ? `— on average ${calc.dealsPerWin} deals to win 1` : `— em média ${calc.dealsPerWin} deals para ganhar 1`}
          </p>
        )}
        <span title={winRateHint} className="cursor-help text-muted-foreground">
          <Info className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Barras */}
      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{en ? 'Loading funnel…' : 'Carregando funil…'}</p>
      ) : stages.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{en ? 'No stages in this funnel.' : 'Sem etapas neste funil.'}</p>
      ) : (
        <div className="flex w-full items-end gap-1">
          {stages.map((s, i) => {
            const count = calc.reached[i];
            const prev = i > 0 ? calc.reached[i - 1] : null;
            const step = prev && prev > 0 ? count / prev : null;
            return (
              <FunnelColumn
                key={s.id}
                showArrow={i > 0}
                step={step}
                arrowHint={prev != null ? `${count} de ${prev} (${pct(step)}) passaram de "${stages[i - 1].name}" para "${s.name}".` : ''}
                count={count}
                height={Math.max(4, (count / max) * 100)}
                color="bg-amber-400"
                name={s.name}
                sub={s.leadTime != null ? `${Math.round(s.leadTime)}d → ${en ? 'won' : 'ganho'} (3m)` : '—'}
                barHint={`${s.name}: ${count} deals alcançaram esta etapa ou além no período (ganhos contam como tendo passado por todas). Filtro: última mudança de etapa na janela + status selecionado.`}
                extra={
                  fmtMoney && ((s.expectedThisMonth ?? 0) > 0 || (s.expectedNextMonth ?? 0) > 0) ? (
                    <span
                      className="mt-0.5 block text-center text-[10px] leading-tight text-emerald-600"
                      title="Receita esperada desta etapa: deals abertos × conversão histórica × AOV, com fechamento estimado pelo lead time (entrada→ganho)."
                    >
                      esperado: {fmtMoney(s.expectedThisMonth ?? 0)} este mês · {fmtMoney(s.expectedNextMonth ?? 0)} próx.
                    </span>
                  ) : null
                }
              />
            );
          })}
          {/* Coluna final Won (verde) */}
          <FunnelColumn
            showArrow
            step={calc.reached[calc.lastIdx] > 0 ? calc.wonCount / calc.reached[calc.lastIdx] : null}
            arrowHint={`${calc.wonCount} de ${calc.reached[calc.lastIdx] ?? 0} (${pct(calc.reached[calc.lastIdx] > 0 ? calc.wonCount / calc.reached[calc.lastIdx] : null)}) que alcançaram a última etapa foram ganhos.`}
            count={calc.wonCount}
            height={Math.max(4, (calc.wonCount / max) * 100)}
            color="bg-emerald-500"
            name="Won"
            sub={en ? 'won in period' : 'ganhos no período'}
            barHint={`Won: ${calc.wonCount} deals ganhos cuja última mudança de etapa caiu na janela e com status no filtro.`}
          />
        </div>
      )}

      <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" /> {en ? 'Reached the stage' : 'Alcançaram a etapa'}</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" /> {en ? 'Won' : 'Ganhos (Won)'}</span>
        <span>· {deals.length} {en ? 'deals in period' : 'deals no período'}</span>
      </div>
    </div>
  );
}

function FunnelColumn({
  showArrow,
  step,
  arrowHint,
  count,
  height,
  color,
  name,
  sub,
  barHint,
  extra,
}: {
  showArrow: boolean;
  step: number | null;
  arrowHint: string;
  count: number;
  height: number;
  color: string;
  name: string;
  sub: string;
  barHint: string;
  extra?: React.ReactNode;
}) {
  return (
    <>
      {showArrow && (
        <div className="flex h-56 flex-shrink-0 flex-col items-center justify-center px-0.5 text-[11px] text-muted-foreground" title={arrowHint}>
          <ChevronRight className="h-4 w-4" />
          <span className="font-medium">{step == null ? '—' : pct(step)}</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <span className="mb-1 text-base font-semibold text-foreground">{count}</span>
        <div className="flex h-48 w-full items-end" title={barHint}>
          <div className={`w-full rounded-t ${color}`} style={{ height: `${height}%` }} />
        </div>
        <span className="mt-1.5 text-center text-xs font-medium leading-tight text-foreground">{name}</span>
        <span className="text-center text-[11px] text-muted-foreground">{sub}</span>
        {extra}
      </div>
    </>
  );
}
