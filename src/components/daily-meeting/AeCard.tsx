// Corpo da tela do AE: receita do dia, receita do mês e a quebra por funil
// (receita realizada vs esperada/meta/projeção + atividades feitas/a fazer
// hoje em cada funil). Todos os dados vêm do mesmo lugar do dashboard.

import type { PersonEntry, MeetingMode } from '@/hooks/useDailyMeeting';
import { formatMoney, formatPct } from '@/lib/dailyMeetingStatus';
import { pctTone } from './statusVisuals';

interface Props {
  entry: PersonEntry;
  mode: MeetingMode;
}

// Atividades de hoje coloridas pela CONCLUSÃO (feitas ÷ total). Verde = tudo
// feito; âmbar = ainda há pendência; cinza = nada para hoje.
function ActivitiesCell({ done, todo }: { done: number; todo: number }) {
  const total = done + todo;
  if (total === 0) return <span className="text-muted-foreground">—</span>;
  const allDone = todo === 0;
  return (
    <span className="tabular-nums">
      <span className={allDone ? 'text-emerald-700' : 'text-foreground'}>
        {done}/{total} feitas
      </span>
      {todo > 0 && <span className="text-amber-700"> · {todo} a fazer</span>}
    </span>
  );
}

export function AeCard({ entry }: Props) {
  const ae = entry.ae!;
  // Valor completo na moeda da conta (EUR/USD/BRL), com decimais.
  const money = (v: number) => formatMoney(v, ae.currency);
  // % de PROGRESSO (realizado vs meta do mês) — só pra exibir o número.
  const monthRatio = ae.monthTarget > 0 ? ae.monthRealized / ae.monthTarget : 0;
  const projRatio = ae.monthTarget > 0 ? ae.monthProjection / ae.monthTarget : 0;
  const dayExpectedRatio = ae.expectedPerDay > 0 ? ae.todayRealized / ae.expectedPerDay : 0;
  const monthGap = ae.monthExpectedToDate - ae.monthRealized;
  // Cor pelo RITMO (realizado vs esperado-até-hoje), não pelo progresso bruto —
  // senão no meio do mês quase tudo fica vermelho.
  const paceTone = (realized: number, expected: number) =>
    pctTone(expected > 0 ? realized / expected : 1);

  return (
    <div className="flex flex-1 flex-col gap-4 min-h-0">
      {/* Linha 1: receita do DIA, do MÊS e atividades do AE */}
      <div className="grid grid-cols-3 gap-4">
        {/* Dia */}
        <div className="rounded-xl bg-muted/60 p-5">
          <p className="text-base text-muted-foreground">Receita de hoje</p>
          <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight">
            <span className={pctTone(dayExpectedRatio)}>{money(ae.todayRealized)}</span>
            <span className="text-2xl font-medium text-muted-foreground">
              {' '}/ {money(ae.expectedPerDay)} esperado
            </span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Necessário p/ bater o mês:{' '}
            <span className="font-medium text-foreground">{money(ae.neededPerDay)}</span> por
            dia útil ({ae.remainingBusinessDays} restantes)
          </p>
        </div>

        {/* Mês */}
        <div className="rounded-xl bg-muted/60 p-5">
          <p className="text-base text-muted-foreground">
            Mês · meta {money(ae.monthTarget)}
          </p>
          <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight">
            <span className={paceTone(ae.monthRealized, ae.monthExpectedToDate)}>
              {money(ae.monthRealized)}
            </span>
            <span className="ml-2 text-2xl font-medium text-muted-foreground">
              ({formatPct(monthRatio)})
            </span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Esperado até hoje: {money(ae.monthExpectedToDate)}
            {monthGap > 0 ? (
              <span className="font-medium text-amber-700"> · gap {money(monthGap)}</span>
            ) : (
              <span className="font-medium text-emerald-700"> · no ritmo</span>
            )}{' '}
            · projeção{' '}
            <span className={`font-medium ${pctTone(projRatio)}`}>
              {money(ae.monthProjection)} ({formatPct(projRatio)})
            </span>
          </p>
        </div>

        {/* Atividades do AE (regra de New Clients) */}
        <div className="rounded-xl bg-muted/60 p-5">
          <p className="text-base text-muted-foreground">Atividades do AE · hoje</p>
          <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight">
            {ae.aeActionsDoneToday}
            <span className="text-2xl font-medium text-muted-foreground"> feitas</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Todos os funis exceto New Clients; em New Clients, só de “Demonstrated
            interest” em diante.
          </p>
        </div>
      </div>

      {/* Linha 2: quebra por funil (receita + atividades) */}
      <div className="flex-1 rounded-xl border bg-card p-5 min-h-0 overflow-auto">
        <p className="mb-3 text-base font-medium">Por funil · mês</p>
        <table className="w-full text-base">
          <thead>
            <tr className="text-left text-sm text-muted-foreground">
              <th className="pb-2 font-normal">Funil</th>
              <th className="pb-2 font-normal text-right">Realizado / meta</th>
              <th className="pb-2 font-normal text-right">Esperado hoje</th>
              <th className="pb-2 font-normal text-right">Projeção</th>
              <th className="pb-2 font-normal text-right">Atividades hoje</th>
            </tr>
          </thead>
          <tbody>
            {ae.funnels.map((f) => {
              const ratio = f.monthTarget > 0 ? f.monthRealized / f.monthTarget : 0;
              const fProjRatio = f.monthTarget > 0 ? f.projection / f.monthTarget : 0;
              return (
                <tr key={f.pipelineId} className="border-t">
                  <td className="py-2.5 font-medium">{f.name}</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {money(f.monthRealized)} / {money(f.monthTarget)}{' '}
                    <span className={`font-semibold ${paceTone(f.monthRealized, f.monthExpectedToDate)}`}>
                      {formatPct(ratio)}
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {money(f.monthExpectedToDate)}
                  </td>
                  <td className={`py-2.5 text-right tabular-nums ${pctTone(fProjRatio)}`}>
                    {money(f.projection)} ({formatPct(fProjRatio)})
                  </td>
                  <td className="py-2.5 text-right">
                    <ActivitiesCell done={f.activitiesDoneToday} todo={f.activitiesTodoToday} />
                  </td>
                </tr>
              );
            })}
            <tr className="border-t font-bold">
              <td className="py-2.5">Total</td>
              <td className="py-2.5 text-right tabular-nums">
                {money(ae.monthRealized)} / {money(ae.monthTarget)}{' '}
                <span className={paceTone(ae.monthRealized, ae.monthExpectedToDate)}>
                  {formatPct(monthRatio)}
                </span>
              </td>
              <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                {money(ae.monthExpectedToDate)}
              </td>
              <td className={`py-2.5 text-right tabular-nums ${pctTone(projRatio)}`}>
                {money(ae.monthProjection)} ({formatPct(projRatio)})
              </td>
              <td className="py-2.5 text-right">
                <ActivitiesCell done={ae.activitiesDoneToday} todo={ae.activitiesTodoToday} />
              </td>
            </tr>
            {ae.funnels.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-muted-foreground">
                  Sem metas por funil para este mês (Planejamento → Metas por pipeline).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
