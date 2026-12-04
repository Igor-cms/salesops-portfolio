// Tela de detalhe do SDR no Check-out Semanal: histórico semanal do mês,
// acumulado com projeção, conversões, rastro SDR → receita e notas
// estruturadas (com registro de impedimentos).

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Info, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import type { WeeklyReviewData, SdrVM, OriginStats } from '@/hooks/useWeeklyReview';
import { formatMoney, formatPct } from '@/lib/dailyMeetingStatus';
import { STATUS_DOT } from '@/components/daily-meeting/statusVisuals';

function projectionTone(pct: number): string {
  if (pct >= 0.95) return 'text-emerald-700';
  if (pct >= 0.8) return 'text-amber-700';
  return 'text-red-700';
}

const ACCENTS = {
  emerald: 'border-emerald-200',
  sky: 'border-sky-200',
} as const;

// Card compacto do rastro reunião → receita para um papel (marcou ou fez).
function OriginCard({
  title,
  stats,
  money,
  accent,
}: {
  title: string;
  stats: OriginStats;
  money: (v: number) => string;
  accent: keyof typeof ACCENTS;
}) {
  return (
    <div className={`flex-1 rounded-xl border-2 ${ACCENTS[accent]} bg-card p-4`}>
      <p className="mb-1 text-sm font-medium">{title}</p>
      <p className="text-4xl font-bold tabular-nums tracking-tight">{money(stats.revenueClosed)}</p>
      <p className="text-sm text-muted-foreground">receita fechada no mês</p>
      <div className="mt-3 space-y-1.5 text-sm">
        <div className="flex items-center justify-between border-t pt-1.5">
          <span className="text-muted-foreground">Pipeline gerado</span>
          <span className="font-semibold tabular-nums">{money(stats.pipelineGenerated)}</span>
        </div>
        <div className="flex items-center justify-between border-t pt-1.5">
          <span className="text-muted-foreground">Negócios fechados</span>
          <span className="font-semibold tabular-nums">{stats.dealsCount}</span>
        </div>
        <div className="flex items-center justify-between border-t pt-1.5">
          <span className="text-muted-foreground">Ticket médio</span>
          <span className="font-semibold tabular-nums">{money(stats.avgTicket)}</span>
        </div>
        <div className="flex items-center justify-between border-t pt-1.5">
          <span className="text-muted-foreground">Ciclo médio</span>
          <span className="font-semibold tabular-nums">
            {stats.avgCycleDays != null ? `${Math.round(stats.avgCycleDays)} dias` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

interface Props {
  data: WeeklyReviewData;
  sdr: SdrVM;
  onBack: () => void;
  onAddNote: (input: {
    userId: string;
    clientId: string;
    categoryId: string | null;
    description: string;
    isImpediment: boolean;
    ownerName: string | null;
    dueDate: string | null;
  }) => Promise<void>;
}

export function SdrDetailView({ sdr, onBack, onAddNote }: Props) {
  const money = (v: number) => formatMoney(v, sdr.currency);
  const { data: categories } = useQuery({
    queryKey: ['note-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('note_categories')
        .select('id, name')
        .eq('is_active', true);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; name: string }[];
    },
    staleTime: 5 * 60_000,
  });

  // form de nota
  const [categoryId, setCategoryId] = useState<string>('none');
  const [description, setDescription] = useState('');
  const [isImpediment, setIsImpediment] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const canSubmit = description.trim().length > 0 && !saving;

  const submitNote = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await onAddNote({
        userId: sdr.userId,
        clientId: sdr.clientId,
        categoryId: categoryId === 'none' ? null : categoryId,
        description: description.trim(),
        isImpediment,
        ownerName: isImpediment ? ownerName.trim() || null : null,
        dueDate: isImpediment ? dueDate || null : null,
      });
      setCategoryId('none');
      setDescription('');
      setIsImpediment(false);
      setOwnerName('');
      setDueDate('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 min-h-0">
      {/* Cabeçalho */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Voltar
        </Button>
        <h1 className="flex items-center gap-3 text-2xl font-bold">
          <span className={`inline-block h-3 w-3 rounded-full ${STATUS_DOT[sdr.weekColor]}`} />
          {sdr.name}
          <span className="text-lg font-normal text-muted-foreground">{sdr.clientName}</span>
        </h1>
        <p className="text-lg text-muted-foreground">{sdr.weekReason}</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Histórico semanal */}
        {/* overflow-x-auto: em tela estreita a tabela rola dentro do card em
            vez de esticar a página. */}
        <div className="col-span-2 overflow-x-auto rounded-xl border bg-card p-4">
          <p className="mb-2 text-base font-medium">Histórico semanal · realizado/meta</p>
          <table className="w-full text-base">
            <thead>
              <tr className="text-left text-sm text-muted-foreground">
                <th className="pb-2 font-normal">Semana</th>
                {sdr.metrics.map((m) => (
                  <th key={m.goalId} className="pb-2 font-normal text-right">
                    {m.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sdr.weeks.map((row) => (
                <tr key={row.week.index} className="border-t">
                  <td className="py-2.5 font-semibold">
                    <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[row.color]}`} />
                    W{row.week.index}
                    {row.goalChanges.map((c, i) => (
                      <span
                        key={i}
                        className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted-foreground"
                      >
                        <Info className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        meta alterada: {c.field} {c.oldValue ?? '—'}→{c.newValue ?? '—'} por{' '}
                        {c.changedByName ?? '?'} — {c.reason ?? 'sem motivo registrado'}
                      </span>
                    ))}
                  </td>
                  {row.values.map((v, i) => (
                    <td key={i} className="py-2.5 text-right tabular-nums">
                      {v.realized}/{Math.round(v.target)}
                    </td>
                  ))}
                </tr>
              ))}
              {sdr.weeks.length === 0 && (
                <tr>
                  <td colSpan={1 + sdr.metrics.length} className="py-4 text-muted-foreground">
                    Nenhuma semana fechada neste mês.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Conversões */}
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-base font-medium">Conversões · mês</p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <p className="text-3xl font-bold tabular-nums tracking-tight">
                {sdr.conversions.activitiesToMeetings != null
                  ? formatPct(sdr.conversions.activitiesToMeetings)
                  : '—'}
              </p>
              <p className="text-sm text-muted-foreground">Atividades → Reuniões</p>
            </div>
            <div>
              <p className="text-3xl font-bold tabular-nums tracking-tight">
                {sdr.conversions.meetingsHeldRate != null
                  ? formatPct(sdr.conversions.meetingsHeldRate)
                  : '—'}
              </p>
              <p className="text-sm text-muted-foreground">
                Reuniões realizadas
                {sdr.conversions.meetingsHeldRate != null && (
                  <span> · no-show: {100 - Math.round(sdr.conversions.meetingsHeldRate * 100)}%</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-3xl font-bold tabular-nums tracking-tight">
                {sdr.conversions.heldToDeals != null ? formatPct(sdr.conversions.heldToDeals) : '—'}
              </p>
              <p className="text-sm text-muted-foreground">Realizada → Negócio</p>
            </div>
          </div>
        </div>
      </div>

      {/* Semana fechada + acumulado do mês — cards grandes para métricas
          principais (std:*) e cards menores para custom top-level, com submetas
          agrupadas dentro do respectivo card pai, igual à Reunião Diária. */}
      <div className="flex flex-wrap content-stretch gap-4">
        {sdr.metrics.map((m) => {
          const isPrimary = m.goalId.startsWith('std:');
          const weekPct = m.weekTarget > 0 ? m.weekRealized / m.weekTarget : 0;
          return (
            <div
              key={m.goalId}
              className={`flex flex-col rounded-xl border bg-card p-5 ${
                isPrimary ? 'flex-[2_1_340px]' : 'flex-[1_1_230px]'
              }`}
            >
              <p className={`${isPrimary ? 'text-lg' : 'text-base'} font-semibold leading-tight`}>
                {m.name}
              </p>
              <p className="text-sm text-muted-foreground">Semana fechada</p>
              <p
                className={`mt-1 font-bold tabular-nums tracking-tight ${
                  isPrimary ? 'text-5xl' : 'text-4xl'
                }`}
              >
                <span className={projectionTone(weekPct)}>{m.weekRealized}</span>
                <span
                  className={`font-medium text-muted-foreground ${
                    isPrimary ? 'text-2xl' : 'text-xl'
                  }`}
                >
                  {' '}/ {Math.round(m.weekTarget)}
                </span>
                {m.weekTarget > 0 && (
                  <span
                    className={`ml-2 font-medium ${projectionTone(weekPct)} ${
                      isPrimary ? 'text-2xl' : 'text-xl'
                    }`}
                  >
                    {formatPct(weekPct)}
                  </span>
                )}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Mês:{' '}
                <span className="font-medium tabular-nums text-foreground">
                  {m.monthRealized}/{m.monthTarget}
                </span>
                {m.monthTarget > 0 && <span> ({formatPct(m.monthRealized / m.monthTarget)})</span>}
                {' · '}projeção:{' '}
                <span className={`font-semibold tabular-nums ${projectionTone(m.projection.projectionPct)}`}>
                  {Math.round(m.projection.projection)} ({formatPct(m.projection.projectionPct)})
                </span>
              </p>

              {/* Submetas: aparecem dentro do card do pai, como na Reunião
                  Diária. Cada linha mostra realizado/meta da semana. */}
              {m.subgoals && m.subgoals.length > 0 && (
                <div className="mt-3 space-y-1 rounded-lg bg-muted/40 p-2">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Submetas
                  </p>
                  {m.subgoals.map((s) => {
                    const subPct = s.weekTarget > 0 ? s.weekRealized / s.weekTarget : 0;
                    return (
                      <div
                        key={s.goalId}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">
                          {s.name}
                        </span>
                        <span className="tabular-nums font-medium">
                          <span className={projectionTone(subPct)}>{s.weekRealized}</span>
                          <span className="text-muted-foreground">
                            {' '}/ {Math.round(s.weekTarget)}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Métricas padrão: valor auto-reportado (acima) vs dados reais do
                  Pipedrive — só aparece quando há divergência, para auditar. */}
              {m.weekRealizedReal != null &&
                (m.weekRealizedReal !== m.weekRealized || m.monthRealizedReal !== m.monthRealized) && (
                  <p
                    className="mt-2 text-xs text-amber-600"
                    title="Auto-reportado no check-out (número principal) vs dados reais do Pipedrive (atividades/reuniões/deals). Divergência = revisar o que foi reportado."
                  >
                    Dados reais (Pipedrive): semana {m.weekRealizedReal} · mês {m.monthRealizedReal}
                  </p>
                )}
            </div>
          );
        })}
      </div>

      <div className="grid flex-1 grid-cols-3 gap-4 min-h-0">
        {/* Rastro reunião → receita: marcou (SDR) × fez (AE), separados */}
        <div className="flex flex-col gap-3">
          <OriginCard
            title="Como SDR · reuniões que marcou"
            stats={sdr.origin.asScheduler}
            money={money}
            accent="emerald"
          />
          <OriginCard
            title="Como AE · reuniões que fez"
            stats={sdr.origin.asPerformer}
            money={money}
            accent="sky"
          />
        </div>

        {/* Notas estruturadas */}
        <div className="col-span-2 flex flex-col rounded-xl border bg-card p-4 min-h-0">
          <p className="mb-2 text-base font-medium">Notas estruturadas · mês</p>
          <div className="flex-1 space-y-2 overflow-auto">
            {sdr.notes.map((n) => (
              <div key={n.id} className="rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  {n.category && <Badge variant="secondary">{n.category}</Badge>}
                  {n.isImpediment && (
                    <Badge className="border-red-200 bg-red-50 text-red-800 hover:bg-red-50">
                      Impedimento
                    </Badge>
                  )}
                  <p className="leading-snug">{n.description}</p>
                </div>
                {n.isImpediment && (n.ownerName || n.dueDate) && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {n.ownerName && <span>Dono: {n.ownerName}</span>}
                    {n.ownerName && n.dueDate && ' · '}
                    {n.dueDate && (
                      <span>
                        prazo {new Date(`${n.dueDate}T12:00:00`).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </span>
                    )}
                  </p>
                )}
              </div>
            ))}
            {sdr.notes.length === 0 && (
              <p className="text-muted-foreground">Nenhuma nota registrada neste mês.</p>
            )}
          </div>

          {/* Adicionar nota */}
          <div className="mt-3 space-y-2 border-t pt-3">
            <div className="grid grid-cols-[1fr_2.5fr_auto] items-end gap-2">
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Categoria</p>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Categoria" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria</SelectItem>
                    {(categories ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Descrição</p>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="O que foi observado"
                />
              </div>
              <Button onClick={submitNote} disabled={!canSubmit}>
                <Plus className="mr-1 h-4 w-4" /> Adicionar
              </Button>
            </div>
            <div className="flex items-end gap-4">
              <label className="flex h-10 cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={isImpediment}
                  onCheckedChange={(v) => setIsImpediment(v === true)}
                />
                É impedimento
              </label>
              {isImpediment && (
                <>
                  <div>
                    <p className="mb-1 text-sm text-muted-foreground">Dono</p>
                    <Input
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Quem resolve"
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-sm text-muted-foreground">Prazo</p>
                    <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
