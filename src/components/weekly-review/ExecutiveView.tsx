// Tela 1 do Check-out Semanal: visão executiva. Abre e fecha a reunião.
// Tabela de contas (projeção colorida, necessário/dia, funil crítico),
// resumo dos SDRs e compromissos da semana anterior com idade.

import { AlertTriangle, ArrowRight, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { WeeklyReviewData, AccountVM, SdrVM } from '@/hooks/useWeeklyReview';
import { formatMoney, formatPct } from '@/lib/dailyMeetingStatus';
import { STATUS_DOT } from '@/components/daily-meeting/statusVisuals';

const PCT_COLOR = { green: 'text-emerald-700', yellow: 'text-amber-700', red: 'text-red-700' };

interface Props {
  data: WeeklyReviewData;
  onOpenAccount: (account: AccountVM) => void;
  onOpenSdr: (sdr: SdrVM) => void;
  onToggleCommitment: (id: string, done: boolean) => void;
  onGoToCommitments: () => void;
}

export function ExecutiveView({ data, onOpenAccount, onOpenSdr, onToggleCommitment, onGoToCommitments }: Props) {
  const offTrack = data.accounts.filter((a) => a.color !== 'green').length;

  return (
    <div className="flex h-full flex-col gap-4 min-h-0">
      {/* Cabeçalho da semana */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">
            Semana {data.weekIndex} de {data.monthLabel} · fechada sex{' '}
            {new Date(`${data.reviewWeekEnd}T12:00:00`).toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
            })}{' '}
            · {data.remainingBusinessDays} dias úteis restantes
          </h1>
          <p className="text-muted-foreground">
            Pauta: compromissos → visão executiva → contas e SDRs em atenção → novos compromissos.
            Verdes não apresentam.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data.pendingPlans.length > 0 && (
            <span className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-800">
              <AlertTriangle className="h-4 w-4" /> Sem plano: {data.pendingPlans.join(', ')}
            </span>
          )}
          <span
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
              offTrack > 0
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {offTrack > 0 ? `${offTrack} conta(s) fora da projeção` : 'Todas as contas na projeção'}
          </span>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-3 gap-4 min-h-0">
        {/* Contas */}
        <div className="col-span-2 flex flex-col gap-4 min-h-0">
          {/* overflow-x-auto: em tela estreita a tabela rola dentro do card em
              vez de esticar a página. */}
          <div className="overflow-x-auto rounded-xl border bg-card p-4">
            <p className="mb-2 text-base font-medium">Contas · mês</p>
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-sm text-muted-foreground">
                  <th className="pb-2 font-normal">Conta</th>
                  <th className="pb-2 font-normal text-right">Meta</th>
                  <th className="pb-2 font-normal text-right">Realizado</th>
                  <th className="pb-2 font-normal text-right">Projeção</th>
                  <th className="pb-2 font-normal text-right">Necessário/dia</th>
                  <th className="pb-2 font-normal">Funil crítico</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((a) => (
                  <tr
                    key={a.clientId}
                    className="cursor-pointer border-t hover:bg-muted/40"
                    onClick={() => onOpenAccount(a)}
                  >
                    <td className="py-2.5 font-semibold">
                      <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[a.color]}`} />
                      {a.clientName}
                      {a.needsPlan && !a.hasPlan && (
                        <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800">
                          sem plano
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">{formatMoney(a.monthTarget, a.currency)}</td>
                    <td className="py-2.5 text-right tabular-nums">{formatMoney(a.realized, a.currency)}</td>
                    <td className={`py-2.5 text-right font-semibold tabular-nums ${PCT_COLOR[a.color]}`}>
                      {formatMoney(a.projection.projection, a.currency)} ({formatPct(a.projection.projectionPct)})
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {formatMoney(a.projection.neededPerDay, a.currency)}
                    </td>
                    <td className="py-2.5">
                      {a.criticalFunnel ? (
                        <span>
                          {a.criticalFunnel.name}{' '}
                          <span className="text-red-700">
                            (gap {formatMoney(a.criticalFunnel.gap, a.currency)})
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />
                    </td>
                  </tr>
                ))}
                {data.accounts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-muted-foreground">
                      Nenhuma conta com meta configurada para este mês.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* SDRs */}
          <div className="overflow-x-auto rounded-xl border bg-card p-4">
            <p className="mb-2 text-base font-medium">SDRs · semana fechada</p>
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-sm text-muted-foreground">
                  <th className="pb-2 font-normal">SDR</th>
                  <th className="pb-2 font-normal">Semana (realizado/meta)</th>
                  <th className="pb-2 font-normal text-right">Ativ → Reuniões</th>
                  <th className="pb-2 font-normal text-right">Receita originada</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {data.sdrs.map((s) => (
                  <tr
                    key={`${s.userId}:${s.clientId}`}
                    className="cursor-pointer border-t hover:bg-muted/40"
                    onClick={() => onOpenSdr(s)}
                  >
                    <td className="py-2.5 font-semibold">
                      <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[s.weekColor]}`} />
                      {s.name} <span className="text-sm font-normal text-muted-foreground">{s.clientName}</span>
                    </td>
                    <td className="py-2.5 tabular-nums">
                      {s.metrics.map((m) => `${m.weekRealized}/${m.weekTarget}`).join(' · ')}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {s.conversions.activitiesToMeetings != null
                        ? formatPct(s.conversions.activitiesToMeetings)
                        : '—'}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">
                      {formatMoney(s.origin.asScheduler.revenueClosed, s.currency)}
                    </td>
                    <td className="py-2.5 text-right">
                      <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />
                    </td>
                  </tr>
                ))}
                {data.sdrs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-muted-foreground">
                      Nenhum SDR com metas ativas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* AEs (contas) · semana e mês — agregado do que cada AE fez */}
          <div className="overflow-x-auto rounded-xl border bg-card p-4">
            <p className="mb-2 text-base font-medium">Contas · AEs · semana e mês</p>
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-sm text-muted-foreground">
                  <th className="pb-2 font-normal">AE</th>
                  <th className="pb-2 font-normal text-right">Semana (realizado/meta)</th>
                  <th className="pb-2 font-normal text-right">Mês (realizado/meta)</th>
                  <th className="pb-2 font-normal text-right">Projeção</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {data.aes.map((ae) => {
                  const account = data.accounts.find((a) => a.clientId === ae.clientId);
                  return (
                    <tr
                      key={`${ae.userId}:${ae.clientId}`}
                      className={`border-t ${account ? 'cursor-pointer hover:bg-muted/40' : ''}`}
                      onClick={() => account && onOpenAccount(account)}
                    >
                      <td className="py-2.5 font-semibold">
                        <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[ae.weekColor]}`} />
                        {ae.name} <span className="text-sm font-normal text-muted-foreground">{ae.clientName}</span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatMoney(ae.weekRealized, ae.currency)} / {formatMoney(ae.weekTarget, ae.currency)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatMoney(ae.monthRealized, ae.currency)} / {formatMoney(ae.monthTarget, ae.currency)}
                      </td>
                      <td className={`py-2.5 text-right font-semibold tabular-nums ${PCT_COLOR[ae.weekColor]}`}>
                        {formatMoney(ae.projection.projection, ae.currency)} ({formatPct(ae.projection.projectionPct)})
                      </td>
                      <td className="py-2.5 text-right">
                        {account && <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />}
                      </td>
                    </tr>
                  );
                })}
                {data.aes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-muted-foreground">
                      Nenhum AE com meta/receita no período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Compromissos da semana anterior */}
        <div className="flex flex-col rounded-xl border bg-card p-4 min-h-0">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-base font-medium">Compromissos da semana anterior</p>
            <Button variant="ghost" size="sm" onClick={onGoToCommitments}>
              Novos <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
          <div className="flex-1 space-y-2 overflow-auto">
            {data.prevCommitments.map((c) => (
              <div
                key={`${c.source}:${c.id}`}
                className={`rounded-lg border p-3 ${
                  c.status === 'open' && c.ageWeeks >= 1
                    ? 'border-red-200 bg-red-50/60'
                    : 'border-border'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    className="mt-0.5 shrink-0"
                    onClick={() => c.source === 'weekly' && onToggleCommitment(c.id, c.status !== 'done')}
                    title={c.status === 'done' ? 'Feito' : 'Marcar como feito'}
                  >
                    {c.status === 'done' ? (
                      <Check className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <X className="h-5 w-5 text-red-500" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className={`leading-snug ${c.status === 'done' ? 'text-muted-foreground line-through' : ''}`}>
                      {c.description}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {c.ownerName}
                      {c.linkLabel && ` · ${c.linkLabel}`}
                      {c.status === 'open' && c.ageWeeks >= 1 && (
                        <span className="font-medium text-red-700">
                          {' '}· pendente há {c.ageWeeks} semana{c.ageWeeks > 1 ? 's' : ''}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            ))}
            {data.prevCommitments.length === 0 && (
              <p className="text-muted-foreground">Nenhum compromisso pendente. 🎉</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
