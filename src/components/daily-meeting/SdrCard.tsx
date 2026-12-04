// Corpo da tela do SDR: um card por métrica, autossuficiente.
//
// Cada card mostra: no check-in, a META do dia em destaque (o que estamos
// pedindo); no check-out, realizado / meta com %. Abaixo, o histórico das
// últimas 3 entregas DAQUELA métrica (dia · valor · bateu/não bateu) e a
// linha da semana com ritmo. Sem tabela separada e sem roteiro.

import { Check, X } from 'lucide-react';
import type { PersonEntry, MeetingMode, SdrMetricVM } from '@/hooks/useDailyMeeting';
import { formatPct } from '@/lib/dailyMeetingStatus';
import { targetTone } from './statusVisuals';

function weekdayShort(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '');
}

function MetricCard({
  m,
  last3,
  loggedDays,
  mode,
  dense,
  className = '',
}: {
  m: SdrMetricVM;
  last3: string[];
  loggedDays: Set<string>;
  mode: MeetingMode;
  dense: boolean;
  className?: string;
}) {
  // Sem meta não há percentual: mostrar "0%" (ou "100%") inventa um julgamento
  // sobre quem não tinha o que bater. Nesse caso o número sai sozinho, neutro.
  const hasDailyTarget = m.dailyTarget > 0;
  const hasWeekTarget = m.weekTarget > 0;
  const onPace = m.weekRealized >= m.weekExpectedToDate;
  // Compacto: hero menor, histórico mais baixo — cabe mais sem rolar quando a
  // pessoa tem muitas metas.
  const hero = dense ? 'text-3xl' : 'text-5xl';
  const heroSub = dense ? 'text-lg' : 'text-2xl';

  return (
    <div className={`flex flex-col rounded-xl border bg-card ${dense ? 'p-3' : 'p-5'} ${className}`}>
      <p className={`${dense ? 'text-base' : 'text-lg'} font-semibold leading-tight`}>{m.name}</p>

      {/* Hero: check-in mostra a META; check-out mostra realizado / meta */}
      {mode === 'checkin' ? (
        <div className="mt-1">
          <p className="text-sm text-muted-foreground">Meta de hoje</p>
          <p className={`${hero} font-bold tabular-nums tracking-tight`}>{m.dailyTarget}</p>
        </div>
      ) : (
        <div className="mt-1">
          <p className="text-sm text-muted-foreground">Hoje</p>
          <p className={`${hero} font-bold tabular-nums tracking-tight`}>
            <span className={targetTone(m.todayRealized, m.dailyTarget)}>{m.todayRealized}</span>
            <span className={`${heroSub} font-medium text-muted-foreground`}> / {m.dailyTarget}</span>
            {hasDailyTarget && (
              <span
                className={`ml-2 ${heroSub} font-medium ${targetTone(m.todayRealized, m.dailyTarget)}`}
              >
                {formatPct(m.todayRealized / m.dailyTarget)}
              </span>
            )}
          </p>
        </div>
      )}

      {/* Submetas: a soma delas é esta meta. Mostra atingido/meta de cada uma. */}
      {m.subgoals && m.subgoals.length > 0 && (
        <div className="mt-3 space-y-1 rounded-lg bg-muted/40 p-2">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Submetas</p>
          {m.subgoals.map((s) => (
            <div key={s.goalId} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.name}</span>
              {mode === 'checkin' ? (
                <span className="tabular-nums font-medium">{s.dailyTarget}</span>
              ) : (
                <span className="tabular-nums font-medium">
                  <span className={targetTone(s.todayRealized, s.dailyTarget)}>
                    {s.todayRealized}
                  </span>
                  <span className="text-muted-foreground"> / {s.dailyTarget}</span>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Histórico das últimas 3 entregas DESTA métrica */}
      <div className={dense ? 'mt-2' : 'mt-4'}>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Últimas entregas</p>
        <div className="mt-1.5 flex gap-2">
          {last3.length === 0 && <span className="text-sm text-muted-foreground">sem histórico</span>}
          {last3.map((d) => {
            const logged = loggedDays.has(d);
            const v = m.perDay[d] ?? 0;
            // Meta daquele dia: snapshot do log; quando vem 0 (não capturado no
            // check-in, ex.: override só na config), cai na meta efetiva — senão
            // marcaria como batida indevidamente. Só é "batida automática" se a
            // meta efetiva também for 0 (a pessoa realmente não tinha meta).
            // Antes da meta existir (created_at), o alvo daquele dia é 0 — não
            // aplica a meta de hoje retroativamente. Depois: snapshot ou meta atual.
            const dayTarget = (m.startDate && d < m.startDate) ? 0 : (m.perDayTarget[d] || m.dailyTarget);
            const hit = dayTarget <= 0 || v >= dayTarget * 0.9;
            return (
              <div
                key={d}
                className={`flex flex-1 flex-col items-center rounded-lg bg-muted/60 ${dense ? 'py-1' : 'py-2'}`}
              >
                <span className="text-xs text-muted-foreground">{weekdayShort(d)}</span>
                {logged ? (
                  <>
                    <span className={`${dense ? 'text-base' : 'text-xl'} font-semibold tabular-nums`}>
                      {v}
                      {dayTarget > 0 && (
                        <span className="font-normal text-muted-foreground">/{dayTarget}</span>
                      )}
                    </span>
                    {hit ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <X className="h-4 w-4 text-red-500" />
                    )}
                  </>
                ) : (
                  <>
                    <span className={`${dense ? 'text-base' : 'text-xl'} font-semibold tabular-nums text-muted-foreground`}>—</span>
                    <span className="text-[10px] text-muted-foreground">sem check-in</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Semana + ritmo */}
      <p className="mt-auto pt-4 text-sm text-muted-foreground">
        Semana: <span className="tabular-nums">{m.weekRealized} / {m.weekTarget}</span>{' '}
        {hasWeekTarget && (
          <span className={targetTone(m.weekRealized, m.weekTarget)}>
            ({formatPct(m.weekRealized / m.weekTarget)})
          </span>
        )}
        {m.weekExpectedToDate > 0 && (
          <span className={onPace ? 'text-emerald-700' : 'text-red-700'}>
            {' '}· {onPace ? 'no ritmo' : 'abaixo do ritmo'}
          </span>
        )}
      </p>
    </div>
  );
}

interface Props {
  entry: PersonEntry;
  mode: MeetingMode;
}

export function SdrCard({ entry, mode }: Props) {
  const sdr = entry.sdr!;
  const metrics = sdr.metrics;
  const last3 = sdr.last3Days.map((d) => d.date);
  const loggedDays = new Set(sdr.loggedDays);

  if (metrics.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl bg-muted/60 p-5 text-muted-foreground">
        Nenhuma meta diária configurada para esta pessoa (Check-ins → Metas).
      </div>
    );
  }

  // Métricas padrão (Reuniões/Leads/Atividades, goalId 'std:*') ganham destaque:
  // card maior e hero grande. As personalizadas ficam menores. Bento via
  // flex-wrap: cards crescem para preencher a LARGURA (sem buraco na última
  // linha) e as linhas esticam para preencher a ALTURA (content-stretch).
  const isPrimary = (m: SdrMetricVM) => m.goalId.startsWith('std:');
  const hasPrimary = metrics.some(isPrimary);

  return (
    <div className="flex flex-1 flex-wrap content-stretch gap-4 min-h-0 overflow-auto">
      {metrics.map((m) => {
        const primary = isPrimary(m);
        return (
          <MetricCard
            key={m.goalId}
            m={m}
            last3={last3}
            loggedDays={loggedDays}
            mode={mode}
            dense={!primary && (hasPrimary || metrics.length > 4)}
            className={
              primary
                ? 'flex-[2_1_340px] border-primary/30 bg-primary/[0.03]'
                : 'flex-[1_1_230px]'
            }
          />
        );
      })}
    </div>
  );
}
