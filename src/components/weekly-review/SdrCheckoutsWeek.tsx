// Compilado dos check-outs da semana dos SDRs da conta: as MESMAS metas da
// Reunião Diária (padrão + custom), realizado/meta por dia em cards, mais o
// card com o total da semana. Clicar num card expande as submetas — a
// informação exata do que estava no diário daquele dia.
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { CheckoutMetricVM, MonthWeekVM, SdrCheckoutVM } from '@/hooks/useWeeklyAccount';
import type { ISODate } from '@/lib/businessDays';

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${WEEKDAY[d.getDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

// Realizado vs. meta: verde bateu (≥ meta), âmbar abaixo, neutro sem meta.
function toneOf(achieved: number, target: number): string {
  if (target <= 0) return 'text-foreground';
  return achieved >= target ? 'text-emerald-700' : 'text-amber-700';
}

function MetricLine({
  name,
  achieved,
  target,
  sub,
}: {
  name: string;
  achieved: number;
  target: number;
  sub?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${sub ? 'pl-3' : ''}`}>
      <span className={`truncate text-xs ${sub ? 'text-muted-foreground/80' : 'text-muted-foreground'}`} title={name}>
        {sub ? `· ${name}` : name}
      </span>
      <span className="shrink-0 tabular-nums">
        <span className={`font-semibold ${toneOf(achieved, target)}`}>{achieved}</span>
        <span className="text-xs text-muted-foreground">{target > 0 ? ` / ${target}` : ' / —'}</span>
      </span>
    </div>
  );
}

// Um card de números (dia ou semana): metas de topo sempre; expandido, as
// submetas de cada meta aparecem aninhadas — o detalhe exato do diário.
function MetricsCard({
  title,
  badge,
  badgeHint,
  metrics,
  valueOf,
  targetOf,
  expanded,
  onToggle,
  highlight,
  className,
}: {
  title: string;
  badge?: string;
  /** Explicação do badge (tooltip nativo) — ex.: por que a semana teve menos dias. */
  badgeHint?: string;
  metrics: CheckoutMetricVM[];
  valueOf: (m: CheckoutMetricVM) => number;
  targetOf: (m: CheckoutMetricVM) => number;
  expanded: boolean;
  onToggle: () => void;
  highlight?: boolean;
  className?: string;
}) {
  const expandable = metrics.some((m) => m.subgoals && m.subgoals.length > 0);
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`rounded-lg border p-2.5 text-left transition-colors ${
        highlight ? 'border-2 border-primary/40 bg-primary/5' : 'bg-card hover:bg-muted/40'
      } ${className ?? ''}`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={`text-xs font-medium capitalize ${highlight ? 'font-semibold uppercase tracking-wide' : ''}`}>
          {title}
        </span>
        <span className="flex items-center gap-1">
          {badge && (
            <span
              className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
              title={badgeHint}
            >
              {badge}
            </span>
          )}
          {expandable &&
            (expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            ))}
        </span>
      </div>
      <div className="space-y-1">
        {metrics.map((m) => (
          <div key={m.goalId}>
            <MetricLine name={m.name} achieved={valueOf(m)} target={targetOf(m)} />
            {expanded &&
              m.subgoals?.map((s) => (
                <MetricLine key={s.goalId} name={s.name} achieved={valueOf(s)} target={targetOf(s)} sub />
              ))}
          </div>
        ))}
        {metrics.length === 0 && <p className="text-xs text-muted-foreground">Sem metas configuradas.</p>}
      </div>
    </button>
  );
}

// Aviso de semana com menos dias úteis que uma semana cheia. Sem isso, um
// número menor lê como queda de performance, quando na verdade a semana teve
// menos dias (feriado, recorte do mês) ou ainda está correndo.
const PARTIAL_BADGE: Record<string, { label: string; hint: string }> = {
  in_progress: {
    label: 'em andamento',
    hint: 'Semana ainda em curso: só parte dos dias entrou na conta.',
  },
  not_started: {
    label: 'não iniciada',
    hint: 'Semana ainda não começou no período fechado — sem dados, não é queda de performance.',
  },
  holiday: {
    label: 'feriado',
    hint: 'Feriado reduziu os dias úteis desta semana — o total é menor por isso.',
  },
  month_edge: {
    label: 'semana parcial',
    hint: 'Semana cortada pelo início/fim do mês, com menos dias úteis que uma semana cheia.',
  },
};

export function SdrCheckoutsWeek({
  checkouts,
  scope = 'weekly',
  monthWeeks = [],
}: {
  checkouts: SdrCheckoutVM[];
  /** 'monthly' troca os cards diários por cards das semanas do mês. */
  scope?: 'weekly' | 'monthly';
  monthWeeks?: MonthWeekVM[];
}) {
  const isMonthly = scope === 'monthly';
  // Cards expandidos, por chave `${userId}:${dia|semana}`.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // ?? (não ||): um dia com meta gravada 0 é meta real, não "sem snapshot".
  // Só cai na meta configurada (dailyTarget) quando o dia não tem valor.
  const dayTarget = (m: CheckoutMetricVM, day: ISODate) => m.perDayTarget[day] ?? m.dailyTarget;

  // Soma dos dias COM LOG dentro da semana — mesma regra do total do período:
  // dia sem check-out não entra nem no realizado nem na meta.
  const daysInWeek = (sdr: SdrCheckoutVM, week: MonthWeekVM) =>
    sdr.days.filter((d) => d.logDate >= week.start && d.logDate <= week.end).map((d) => d.logDate);

  const weekValue = (m: CheckoutMetricVM, days: ISODate[]) =>
    days.reduce((sum, day) => sum + (m.perDay[day] ?? 0), 0);
  const weekTargetOf = (m: CheckoutMetricVM, days: ISODate[]) =>
    days.reduce((sum, day) => sum + dayTarget(m, day), 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          {isMonthly ? 'Check-outs do mês · SDRs da conta' : 'Check-outs da semana · SDRs da conta'}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {isMonthly
            ? 'As metas da Reunião Diária, realizado / meta por semana do mês e o total do mês. Clique num card para abrir as submetas.'
            : 'As metas da Reunião Diária, realizado / meta por dia e o total da semana. Clique num card para abrir as submetas.'}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {checkouts.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">
            {isMonthly
              ? 'Nenhum check-in/check-out registrado neste mês para esta conta.'
              : 'Nenhum check-in/check-out registrado nesta semana para esta conta.'}
          </p>
        )}
        {checkouts.map((sdr) => (
          <div key={sdr.userId}>
            <p className="mb-2 font-semibold">{sdr.name}</p>
            {/* Mensal: 4–5 cards de semana + o total do mês em destaque. */}
            <div className={`grid gap-2 sm:grid-cols-3 ${isMonthly ? 'lg:grid-cols-6' : 'lg:grid-cols-6'}`}>
              {isMonthly
                ? monthWeeks.map((week) => {
                    const days = daysInWeek(sdr, week);
                    const partial = week.partial ? PARTIAL_BADGE[week.partial] : null;
                    return (
                      <MetricsCard
                        key={week.start}
                        title={week.label}
                        badge={
                          // Semana futura: o motivo do card vazio é não ter
                          // acontecido, não a falta de check-out.
                          week.partial === 'not_started'
                            ? partial!.label
                            : days.length === 0
                              ? 'sem check-out'
                              : partial
                                ? `${partial.label} · ${week.businessDays}d`
                                : undefined
                        }
                        badgeHint={
                          partial
                            ? `${partial.hint} Dias úteis nesta semana: ${week.businessDays} de ${week.expectedBusinessDays}.`
                            : undefined
                        }
                        metrics={sdr.metrics}
                        valueOf={(m) => weekValue(m, days)}
                        targetOf={(m) => weekTargetOf(m, days)}
                        expanded={open.has(`${sdr.userId}:${week.start}`)}
                        onToggle={() => toggle(`${sdr.userId}:${week.start}`)}
                      />
                    );
                  })
                : sdr.days.map((day) => (
                    <MetricsCard
                      key={day.logDate}
                      title={dayLabel(day.logDate)}
                      badge={day.hasCheckout ? undefined : 'sem check-out'}
                      metrics={sdr.metrics}
                      valueOf={(m) => m.perDay[day.logDate] ?? 0}
                      targetOf={(m) => dayTarget(m, day.logDate)}
                      expanded={open.has(`${sdr.userId}:${day.logDate}`)}
                      onToggle={() => toggle(`${sdr.userId}:${day.logDate}`)}
                    />
                  ))}
              {/* Total do período — destacado, fecha a linha de cards do SDR.
                  No mensal ocupa 2 colunas para ficar mais evidente que as semanas. */}
              <MetricsCard
                title={isMonthly ? 'Mês' : 'Semana'}
                metrics={sdr.metrics}
                valueOf={(m) => m.weekAchieved}
                targetOf={(m) => m.weekTarget}
                expanded={open.has(`${sdr.userId}:total`)}
                onToggle={() => toggle(`${sdr.userId}:total`)}
                highlight
                className={isMonthly ? 'sm:col-span-3 lg:col-span-2' : undefined}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
