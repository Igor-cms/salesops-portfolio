// @ts-nocheck
import { useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BarChart2, Pencil, Check, X, Info } from 'lucide-react';
import { format, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useRevenueBreakdown, PipelineRow } from '@/hooks/useRevenueBreakdown';

// ─── helpers ─────────────────────────────────────────────────────────────────

function fmtN(value: number, currency = 'EUR') {
  const symbols: Record<string, string> = { BRL: 'R$', USD: 'US$', EUR: '€' };
  return `${symbols[currency] ?? currency} ${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(Math.round(value))}`;
}

function fmtShort(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function missingBg(missing: number, hasTarget: boolean) {
  if (!hasTarget) return 'text-muted-foreground/40';
  return missing > 0 ? 'bg-red-500/15 text-red-400' : 'bg-green-500/15 text-green-400';
}

function realizedColor(missing: number, hasTarget: boolean) {
  if (!hasTarget) return 'text-foreground/70';
  return missing > 0 ? 'text-red-400' : 'text-green-400';
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ─── Editable target cell ─────────────────────────────────────────────────────

function EditTargetCell({ value, editMode, onSave }: {
  value: number; editMode: boolean; onSave: (v: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const start = () => { setDraft(String(Math.round(value))); setEditing(true); };
  const save = () => {
    const n = parseFloat(draft.replace(',', '.'));
    if (!isNaN(n) && n >= 0) onSave(n);
    setEditing(false);
  };
  const cancel = () => setEditing(false);

  if (!editMode) {
    return (
      <span className="font-medium text-foreground">
        {value > 0 ? fmtShort(value) : <span className="text-muted-foreground/40">—</span>}
      </span>
    );
  }
  if (editing) {
    return (
      <span className="flex items-center gap-1 justify-end">
        <Input autoFocus className="h-6 w-20 text-xs px-1 py-0 text-right" value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); }} />
        <button onClick={save}><Check className="h-3 w-3 text-green-400" /></button>
        <button onClick={cancel}><X className="h-3 w-3 text-muted-foreground" /></button>
      </span>
    );
  }
  return (
    <button onClick={start}
      className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-1 justify-end w-full group">
      {value > 0 ? fmtShort(value) : <span className="text-muted-foreground/40 text-xs">editar</span>}
      <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-50" />
    </button>
  );
}

// ─── Pipeline row ─────────────────────────────────────────────────────────────

function PipelineRowItem({ row, clientId, accountName, rowSpan, isFirst, editMode, maxWeeks, onSaveTarget }: {
  row: PipelineRow; clientId: string; accountName?: string; rowSpan?: number; isFirst?: boolean;
  editMode: boolean; maxWeeks: number; onSaveTarget: (c: string, p: string, v: number) => void;
}) {
  const hasTarget = row.pipelineTarget > 0;
  const paddedWeeks = Array.from({ length: maxWeeks }, (_, i) => row.weekData[i] ?? null).reverse();

  return (
    <tr className={`border-b border-border/30 hover:bg-muted/10 transition-colors ${isFirst ? 'border-t-2 border-t-primary/10' : ''}`}>
      {accountName !== undefined && (
        <td rowSpan={rowSpan}
          className="py-2 px-3 text-xs font-bold text-primary uppercase tracking-wider whitespace-nowrap sticky left-0 bg-card z-20 align-top pt-3 min-w-[60px] border-r border-border/20">
          {accountName}
        </td>
      )}
      <td className="py-2 px-3 text-xs text-muted-foreground whitespace-nowrap sticky left-[68px] bg-card z-10 min-w-[130px]">
        {row.pipelineName}
      </td>
      <td className="py-2 px-3 text-xs text-right text-muted-foreground whitespace-nowrap">
        {fmtShort(row.prevRealized)}
      </td>
      <td className="py-2 px-3 text-xs text-right whitespace-nowrap min-w-[90px]">
        <EditTargetCell value={row.pipelineTarget} editMode={editMode}
          onSave={v => onSaveTarget(clientId, row.pipelineId, v)} />
      </td>
      <td className={`py-2 px-3 text-xs text-right font-semibold whitespace-nowrap ${hasTarget ? realizedColor(row.pipelineTarget - row.totalRealized, true) : 'text-foreground/70'}`}>
        {fmtShort(row.totalRealized)}
      </td>
      <td className="py-2 px-3 text-xs text-right text-muted-foreground whitespace-nowrap">
        {hasTarget ? fmtShort(row.expectedWeekly) : '—'}
      </td>
      <td className="py-2 px-3 text-xs text-right text-muted-foreground whitespace-nowrap">
        {hasTarget ? fmtShort(row.expectedDaily) : '—'}
      </td>
      {paddedWeeks.map((week, i) => {
        if (!week) {
          return [
            <td key={`pad-r-${i}`} className="py-2 px-3 text-xs text-center text-muted-foreground/20">—</td>,
            <td key={`pad-m-${i}`} className="py-2 px-3 text-xs text-center text-muted-foreground/20">—</td>,
          ];
        }
        const active = week.isPast || week.isCurrent;
        return [
          <td key={`${week.label}-r`}
            className={`py-2 px-3 text-xs text-right whitespace-nowrap font-medium ${active ? realizedColor(week.missing, hasTarget) : 'text-muted-foreground/30'}`}>
            {active ? fmtShort(week.realized) : '—'}
          </td>,
          <td key={`${week.label}-m`}
            className={`py-2 px-3 text-xs text-right whitespace-nowrap font-medium ${active ? missingBg(week.missing, hasTarget) : 'text-muted-foreground/20'}`}>
            {active && hasTarget
              ? (week.missing > 0 ? `+${fmtShort(week.missing)}` : fmtShort(week.missing))
              : '—'}
          </td>,
        ];
      })}
    </tr>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function RevenueBreakdownTable() {
  const {
    clientGroups, allWeeks, clientWeeks, isLoading,
    currentMonth, currentYear, today,
    upsertTarget, isSaving,
  } = useRevenueBreakdown();

  const [editMode, setEditMode] = useState(false);

  const handleSaveTarget = useCallback(
    (clientId: string, pipelinePipedriveId: string, revenueTarget: number) => {
      upsertTarget({ clientId, pipelinePipedriveId, revenueTarget });
    }, [upsertTarget]);

  const monthLabel = format(today, "MMMM 'de' yyyy", { locale: ptBR });
  const currMonthLabel = cap(format(today, 'MMMM', { locale: ptBR }));
  const prevMonthLabel = cap(format(subMonths(today, 1), 'MMMM', { locale: ptBR }));
  const maxWeeks = allWeeks.length;

  const weekHeaders = Array.from({ length: maxWeeks }, (_, i) => {
    for (const id of Object.keys(clientWeeks)) {
      const w = clientWeeks[id]?.[i];
      if (w) return { label: `S${i + 1}`, dateRange: `${format(w.start, 'dd/MM')}–${format(w.end, 'dd/MM')}` };
    }
    return { label: `S${i + 1}`, dateRange: '' };
  });

  const anyNeedsTargets = clientGroups.some(g => !g.hasPipelineTargets);

  const firstGroup = clientGroups[0];
  const totalBizDays = firstGroup?.totalBizDays ?? 0;

  return (
    <Card className="mt-4">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart2 className="h-4 w-4 text-primary" />
            Quebra de Receita
            <Badge variant="secondary" className="capitalize text-xs font-medium">{monthLabel}</Badge>
          </CardTitle>
          <Button variant={editMode ? 'default' : 'outline'} size="sm"
            className="h-7 text-xs gap-1" onClick={() => setEditMode(e => !e)}>
            <Pencil className="h-3 w-3" />
            {editMode ? 'Concluir edição' : 'Editar metas por pipeline'}
          </Button>
        </div>
        {anyNeedsTargets && !editMode && (
          <p className="text-xs text-warning flex items-center gap-1 mt-1">
            <Info className="h-3 w-3" />
            Metas por pipeline não configuradas — clique em "Editar metas por pipeline" para definir.
          </p>
        )}
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div className="p-4 space-y-2">
            {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">

            {/* ── Tabela principal de quebra por pipeline ── */}
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="py-2 px-3 text-left text-xs text-muted-foreground font-semibold sticky left-0 bg-muted/40 z-20 whitespace-nowrap min-w-[68px]">
                    Conta
                  </th>
                  <th className="py-2 px-3 text-left text-xs text-muted-foreground font-semibold sticky left-[68px] bg-muted/40 z-10 whitespace-nowrap min-w-[130px]">
                    Pipeline
                  </th>
                  <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                    Feito {prevMonthLabel}
                  </th>
                  <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                    Esperado {currMonthLabel}
                  </th>
                  <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                    Feito {currMonthLabel}
                  </th>
                  <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                    Esperado Semanal
                  </th>
                  <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                    Esperado Diário
                  </th>
                  {[...weekHeaders].reverse().map(wh => [
                    <th key={`${wh.label}-rh`}
                      className="py-2 px-3 text-right text-xs font-semibold whitespace-nowrap text-foreground/60">
                      <span className="block">{wh.label} Realizado</span>
                      {wh.dateRange && <span className="block text-muted-foreground font-normal">{wh.dateRange}</span>}
                    </th>,
                    <th key={`${wh.label}-mh`}
                      className="py-2 px-3 text-right text-xs font-semibold whitespace-nowrap text-foreground/60">
                      Valor faltante {wh.label}
                    </th>,
                  ])}
                </tr>
              </thead>

              <tbody>
                {clientGroups.map(group =>
                  group.pipelineRows.map((row, i) => (
                    <PipelineRowItem
                      key={`${group.clientId}-${row.pipelineId}`}
                      row={row}
                      clientId={group.clientId}
                      accountName={i === 0 ? group.displayName : undefined}
                      rowSpan={i === 0 ? group.pipelineRows.length : undefined}
                      isFirst={i === 0}
                      editMode={editMode}
                      maxWeeks={maxWeeks}
                      onSaveTarget={handleSaveTarget}
                    />
                  ))
                )}
              </tbody>
            </table>

            {/* ── Nota de rodapé sobre o cálculo ── */}
            {clientGroups.length > 0 && maxWeeks > 0 && (
              <p className="text-xs text-muted-foreground/50 px-3 py-2 border-t border-border/40 italic">
                * Semanal: Esperado {currMonthLabel} ÷ {maxWeeks} semanas
                {totalBizDays > 0 && ` | Diário: ÷ ${totalBizDays} dias úteis (${currMonthLabel.toLowerCase()} ${currentYear})`}
              </p>
            )}

            {/* ── Tabela resumo por conta ──
                overflow-x-auto: em tela estreita a tabela rola dentro do card
                em vez de esticar a página. */}
            {clientGroups.length > 0 && (
              <div className="border-t border-border overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-muted/30 border-b border-border">
                      <th className="py-2 px-3 text-left text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        Total
                      </th>
                      <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        {prevMonthLabel}
                      </th>
                      <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        {currMonthLabel} Meta
                      </th>
                      <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        Realizado
                      </th>
                      <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        Missing
                      </th>
                      <th className="py-2 px-3 text-right text-xs text-muted-foreground font-semibold whitespace-nowrap">
                        Novo esperado diário
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientGroups.map(group => {
                      const hasTarget = group.accountTarget > 0;
                      const behind = group.totalMissing > 0;
                      return (
                        <tr key={group.clientId} className="border-b border-border/30 hover:bg-muted/10">
                          <td className="py-2 px-3 text-xs font-bold text-primary uppercase tracking-wider whitespace-nowrap">
                            {group.displayName}
                          </td>
                          <td className="py-2 px-3 text-xs text-right text-muted-foreground whitespace-nowrap">
                            {fmtN(group.totalPrevRealized, group.currency)}
                          </td>
                          <td className="py-2 px-3 text-xs text-right font-semibold whitespace-nowrap">
                            {hasTarget ? fmtN(group.accountTarget, group.currency) : '—'}
                          </td>
                          <td className={`py-2 px-3 text-xs text-right font-semibold whitespace-nowrap ${hasTarget ? (behind ? 'text-red-400' : 'text-green-400') : ''}`}>
                            {fmtN(group.totalRealized, group.currency)}
                          </td>
                          <td className={`py-2 px-3 text-xs text-right font-bold whitespace-nowrap ${hasTarget ? (behind ? 'text-red-400' : 'text-green-400') : 'text-muted-foreground/40'}`}>
                            {hasTarget
                              ? (behind ? fmtN(group.totalMissing, group.currency) : '✓ Meta atingida')
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-xs text-right font-semibold text-warning whitespace-nowrap">
                            {group.remainingBizDays > 0 ? fmtN(group.newExpectedDaily, group.currency) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {editMode && (
              <p className="text-xs text-muted-foreground text-center py-2 border-t border-border bg-muted/10">
                Clique em qualquer meta para editar · Enter para salvar · Esc para cancelar
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
