// Tela de detalhe da conta no Check-out Semanal: funis com tendência das
// semanas fechadas, comparativo com o mês anterior, quebra de New Clients
// por SDR de origem e plano de recuperação (quando a conta está em atenção).

import { useState } from 'react';
import { AlertTriangle, ArrowLeft, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { WeeklyReviewData, AccountVM } from '@/hooks/useWeeklyReview';
import { formatMoney, formatPct } from '@/lib/dailyMeetingStatus';
import { STATUS_DOT } from '@/components/daily-meeting/statusVisuals';
import { AccountStrategicExtras } from '@/components/weekly-review/AccountStrategicExtras';

const PCT_COLOR = { green: 'text-emerald-700', yellow: 'text-amber-700', red: 'text-red-700' };

interface Props {
  data: WeeklyReviewData;
  account: AccountVM;
  onBack: () => void;
  onAddPlanItem: (input: {
    clientId: string | null;
    sdrUserId: string | null;
    description: string;
    estimatedValue: number;
    pipelineId: string | null;
    helpNeeded: string | null;
  }) => Promise<void>;
}

export function AccountDetailView({ account, onBack, onAddPlanItem }: Props) {
  const money = (v: number) => formatMoney(v, account.currency);
  const planCoversGap = account.planTotal >= account.gapToExpected;
  const funnelName = (pipelineId: string | null) =>
    pipelineId ? (account.funnels.find((f) => f.pipelineId === pipelineId)?.name ?? pipelineId) : null;

  // form do plano de recuperação
  const [description, setDescription] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [pipelineId, setPipelineId] = useState<string>('none');
  const [helpNeeded, setHelpNeeded] = useState('');
  const [saving, setSaving] = useState(false);

  const canSubmit = description.trim().length > 0 && Number(estimatedValue) > 0 && !saving;

  const submitPlanItem = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await onAddPlanItem({
        clientId: account.clientId,
        sdrUserId: null,
        description: description.trim(),
        estimatedValue: Number(estimatedValue),
        pipelineId: pipelineId === 'none' ? null : pipelineId,
        helpNeeded: helpNeeded.trim() || null,
      });
      setDescription('');
      setEstimatedValue('');
      setPipelineId('none');
      setHelpNeeded('');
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
          <span className={`inline-block h-3 w-3 rounded-full ${STATUS_DOT[account.color]}`} />
          {account.clientName}
        </h1>
        <p className="text-lg">
          Projeção:{' '}
          <span className={`font-semibold tabular-nums ${PCT_COLOR[account.color]}`}>
            {money(account.projection.projection)} ({formatPct(account.projection.projectionPct)})
          </span>
        </p>
        <p className="text-lg text-muted-foreground">
          Necessário/dia:{' '}
          <span className="font-semibold tabular-nums text-foreground">
            {money(account.projection.neededPerDay)}
          </span>
        </p>
      </div>

      {/* Funis */}
      {/* overflow-x-auto: em tela estreita a tabela rola dentro do card em vez
          de esticar a página. */}
      <div className="overflow-x-auto rounded-xl border bg-card p-4">
        <p className="mb-2 text-base font-medium">Funis · mês</p>
        <table className="w-full text-base">
          <thead>
            <tr className="text-left text-sm text-muted-foreground">
              <th className="pb-2 font-normal">Funil</th>
              <th className="pb-2 font-normal text-right">Meta</th>
              <th className="pb-2 font-normal text-right">Realizado</th>
              <th className="pb-2 font-normal text-right">Esperado</th>
              <th className="pb-2 font-normal text-right">Gap</th>
              <th className="pb-2 font-normal text-right">Projeção</th>
              <th className="pb-2 font-normal text-right">Mês ant.</th>
              <th className="pb-2 font-normal text-center">Tendência</th>
            </tr>
          </thead>
          <tbody>
            {account.funnels.map((f) => (
              <tr key={f.pipelineId} className="border-t">
                <td className="py-2.5 font-semibold">
                  <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[f.color]}`} />
                  {f.name}
                </td>
                <td className="py-2.5 text-right tabular-nums">{money(f.monthTarget)}</td>
                <td className="py-2.5 text-right tabular-nums">{money(f.realized)}</td>
                <td className="py-2.5 text-right tabular-nums">{money(f.expected)}</td>
                <td
                  className={`py-2.5 text-right font-semibold tabular-nums ${
                    f.gap > 0 ? 'text-red-700' : f.gap < 0 ? 'text-emerald-700' : 'text-muted-foreground'
                  }`}
                >
                  {f.gap > 0 ? money(f.gap) : f.gap < 0 ? `+${money(-f.gap)}` : '—'}
                </td>
                <td className={`py-2.5 text-right font-semibold tabular-nums ${PCT_COLOR[f.color]}`}>
                  {money(f.projection.projection)} ({formatPct(f.projection.projectionPct)})
                </td>
                <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                  {money(f.prevMonthRealized)}
                </td>
                <td className="py-2.5 text-center">
                  {f.trend.length > 0 ? (
                    <span className="inline-flex items-center gap-2">
                      {f.trend.map((slice) => {
                        const up = slice.realized >= slice.expected;
                        return (
                          <span
                            key={slice.week.index}
                            className="inline-flex flex-col items-center leading-none"
                            title={`W${slice.week.index}: ${money(slice.realized)} realizado vs ${money(slice.expected)} esperado`}
                          >
                            <span className={`text-lg font-bold ${up ? 'text-emerald-600' : 'text-red-600'}`}>
                              {up ? '↑' : '↓'}
                            </span>
                            <span className="text-[10px] text-muted-foreground">W{slice.week.index}</span>
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Decisões estratégicas do mês + suporte em aberto (modo semanal/mensal) */}
      {account.clientId && <AccountStrategicExtras clientId={account.clientId} />}

      <div className="grid flex-1 grid-cols-3 gap-4 min-h-0">
        {/* New Clients por SDR de origem */}
        {account.newClientsBySdr.length > 0 && (
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-2 text-base font-medium">New Clients · por SDR de origem</p>
            <div className="space-y-2">
              {account.newClientsBySdr.map((s) => (
                <div
                  key={s.sdrUserId ?? 'untracked'}
                  className={`flex items-center justify-between border-t pt-2 first:border-t-0 first:pt-0 ${
                    s.sdrUserId ? '' : 'text-muted-foreground'
                  }`}
                >
                  <span className={s.sdrUserId ? 'font-semibold' : ''}>{s.sdrName}</span>
                  <span className="tabular-nums">
                    <span className="font-semibold">{money(s.revenue)}</span>
                    <span className="text-sm text-muted-foreground">
                      {' '}· {s.dealsCount} negócio{s.dealsCount !== 1 ? 's' : ''}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Plano de recuperação */}
        {account.needsPlan && (
          <div
            className={`flex flex-col rounded-xl border-2 bg-card p-5 min-h-0 ${
              account.newClientsBySdr.length > 0 ? 'col-span-2' : 'col-span-3'
            } ${account.hasPlan ? 'border-amber-300' : 'border-red-300'}`}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-lg font-semibold">Plano de recuperação</p>
              <span
                className={`rounded-lg px-3 py-1.5 text-sm font-medium tabular-nums ${
                  planCoversGap ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
                }`}
              >
                {planCoversGap
                  ? `Plano cobre o gap · ${money(account.planTotal)} vs gap ${money(account.gapToExpected)}`
                  : `Plano NÃO cobre o gap: faltam ${money(account.gapToExpected - account.planTotal)} · ${money(account.planTotal)} vs gap ${money(account.gapToExpected)}`}
              </span>
            </div>

            {!account.hasPlan && (
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-800">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                Sem plano de recuperação — preencher antes da reunião.
              </div>
            )}

            <div className="flex-1 space-y-2 overflow-auto">
              {account.planItems.map((item) => (
                <div key={item.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="leading-snug">{item.description}</p>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {money(item.estimatedValue)}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {funnelName(item.pipelineId) ?? 'Sem funil'}
                    {item.helpNeeded && (
                      <span className="text-amber-800"> · Ajuda: {item.helpNeeded}</span>
                    )}
                  </p>
                </div>
              ))}
              {account.planItems.length === 0 && (
                <p className="text-muted-foreground">Nenhum item registrado ainda.</p>
              )}
            </div>

            {/* Adicionar item */}
            <div className="mt-3 grid grid-cols-[2fr_1fr_1fr_1.5fr_auto] items-end gap-2 border-t pt-3">
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Descrição</p>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ação para recuperar o gap"
                />
              </div>
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Valor estimado</p>
                <Input
                  type="number"
                  min={0}
                  value={estimatedValue}
                  onChange={(e) => setEstimatedValue(e.target.value)}
                  placeholder="R$"
                />
              </div>
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Funil</p>
                <Select value={pipelineId} onValueChange={setPipelineId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Funil" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem funil</SelectItem>
                    {account.funnels.map((f) => (
                      <SelectItem key={f.pipelineId} value={f.pipelineId}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <p className="mb-1 text-sm text-muted-foreground">Ajuda necessária (opcional)</p>
                <Input
                  value={helpNeeded}
                  onChange={(e) => setHelpNeeded(e.target.value)}
                  placeholder="O que precisa de fora"
                />
              </div>
              <Button onClick={submitPlanItem} disabled={!canSubmit}>
                <Plus className="mr-1 h-4 w-4" /> Adicionar
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
