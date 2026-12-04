// Visão MENSAL do time TECH: cada developer tem seu próprio seletor de semana
// (ao lado do nome), os dias viram dropdowns mostrando só o total, e há o
// total da semana selecionada e o total do mês por pessoa.
import { useMemo } from 'react';
import { CheckSquare, ChevronDown, ListChecks, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SubtaskLines, TaskLine } from '@/components/weekly-review/TechCheckoutsWeek';
import { useMonthlyTechReview } from '@/hooks/useWeeklyTech';
import type { DevDayVM, DevWeekVM } from '@/hooks/useWeeklyTech';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dayLabel = (iso: string) =>
  `${WEEKDAY[new Date(`${iso}T12:00:00`).getDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function SummaryTile({
  label,
  value,
  total,
  icon,
}: {
  label: string;
  value: number;
  total: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <p className="text-2xl font-semibold tabular-nums">
        <span className={value === total && total > 0 ? 'text-emerald-600' : ''}>{value}</span>
        <span className="text-base text-muted-foreground"> / {total}</span>
      </p>
    </div>
  );
}

function Ratio({ done, total }: { done: number; total: number }) {
  return (
    <span className="shrink-0 tabular-nums">
      <span className={`font-semibold ${total > 0 && done === total ? 'text-emerald-700' : 'text-amber-700'}`}>
        {done}
      </span>
      <span className="text-xs text-muted-foreground"> / {total}</span>
    </span>
  );
}

function dayBadge(day: DevDayVM): string | undefined {
  if (!day.hasLog) return 'sem check-in';
  if (!day.hasCheckout) return 'sem check-out';
  return undefined;
}

// Dia colapsado: fechado mostra só o total; aberto lista as tarefas do diário.
function DayDropdown({ day }: { day: DevDayVM }) {
  const total = day.doneCount + day.notDoneCount + day.inProgressCount;
  const badge = dayBadge(day);
  return (
    <Collapsible className="rounded-lg border bg-card">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 p-2.5 text-left">
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          <span className="truncate text-xs font-medium capitalize">{dayLabel(day.logDate)}</span>
        </span>
        {total > 0 ? (
          <Ratio done={day.doneCount} total={total} />
        ) : (
          <span className="shrink-0 text-[10px] text-muted-foreground">{badge ?? 'sem tarefas'}</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1 border-t px-2.5 pb-2.5 pt-2">
        {badge && (
          <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
            {badge}
          </span>
        )}
        {day.subtasksTotal > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted-foreground">Subtarefas</span>
            <Ratio done={day.subtasksDone} total={day.subtasksTotal} />
          </div>
        )}
        {day.tasks.length > 0 ? (
          day.tasks.map((t, i) => (
            <div key={`${t.id}:${i}`} className="space-y-0.5">
              <TaskLine task={t} />
              <SubtaskLines task={t} />
            </div>
          ))
        ) : (
          <p className="text-xs text-muted-foreground">Sem tarefas.</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function TotalTile({
  title,
  done,
  total,
  inProgress,
  subtasksDone,
  subtasksTotal,
  highlight,
}: {
  title: string;
  done: number;
  total: number;
  inProgress: number;
  subtasksDone: number;
  subtasksTotal: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-2.5 ${
        highlight ? 'border-2 border-primary/40 bg-primary/5' : 'bg-card'
      }`}
    >
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide">{title}</p>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">Tarefas</span>
        <Ratio done={done} total={total} />
      </div>
      {inProgress > 0 && (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">Em andamento</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-amber-700">{inProgress}</span>
        </div>
      )}
      {subtasksTotal > 0 && (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">Subtarefas</span>
          <Ratio done={subtasksDone} total={subtasksTotal} />
        </div>
      )}
    </div>
  );
}

type WeekEntry = { index: number; start: string; end: string; dev?: DevWeekVM };

function WeekDropdown({ entry }: { entry: WeekEntry }) {
  const dev = entry.dev;
  const done = dev?.weekDone ?? 0;
  const total = dev?.weekTotal ?? 0;
  return (
    <Collapsible className="rounded-lg border bg-card">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 p-2.5 text-left">
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 text-xs font-medium">
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
            Semana {entry.index}
          </span>
          <span className="pl-5 text-[10px] text-muted-foreground">
            {ddmm(entry.start)}–{ddmm(entry.end)}
          </span>
        </span>
        {total > 0 ? (
          <Ratio done={done} total={total} />
        ) : (
          <span className="shrink-0 text-[10px] text-muted-foreground">sem tarefas</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1.5 border-t px-2.5 pb-2.5 pt-2">
        {dev ? (
          <>
            {dev.weekInProgress > 0 && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-muted-foreground">Em andamento</span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-amber-700">
                  {dev.weekInProgress}
                </span>
              </div>
            )}
            {dev.weekSubtasksTotal > 0 && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-muted-foreground">Subtarefas</span>
                <Ratio done={dev.weekSubtasksDone} total={dev.weekSubtasksTotal} />
              </div>
            )}
            {dev.days.map((day) => (
              <DayDropdown key={day.logDate} day={day} />
            ))}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Sem registros nesta semana.</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function DevMonthBlock({ name, weeks }: { name: string; weeks: WeekEntry[] }) {
  const withData = weeks.filter((w) => w.dev);

  const monthTotals = useMemo(() => {
    const acc = { done: 0, total: 0, inProgress: 0, subDone: 0, subTotal: 0 };
    for (const w of withData) {
      const d = w.dev!;
      acc.done += d.weekDone;
      acc.total += d.weekTotal;
      acc.inProgress += d.weekInProgress;
      acc.subDone += d.weekSubtasksDone;
      acc.subTotal += d.weekSubtasksTotal;
    }
    return acc;
  }, [withData]);

  return (
    <div className="rounded-lg border p-3">
      <p className="mb-2 font-semibold">{name}</p>
      <div className="grid items-start gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {weeks.map((w) => (
          <WeekDropdown key={w.index} entry={w} />
        ))}
        <TotalTile
          title="Mês"
          done={monthTotals.done}
          total={monthTotals.total}
          inProgress={monthTotals.inProgress}
          subtasksDone={monthTotals.subDone}
          subtasksTotal={monthTotals.subTotal}
          highlight
        />
      </div>
    </div>
  );
}

export function TechMonthlyView({ monthDate }: { monthDate: Date }) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth() + 1;
  const { data, isLoading, refetch, isFetching } = useMonthlyTechReview(true, year, month);

  const monthLabel = monthDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const devs = useMemo(() => {
    const map = new Map<string, { name: string; weeks: WeekEntry[] }>();
    for (const w of data?.weeks ?? []) {
      for (const d of w.data.devs) {
        if (!map.has(d.userId)) map.set(d.userId, { name: d.name, weeks: [] });
      }
    }
    for (const [userId, entry] of map) {
      entry.weeks = (data?.weeks ?? []).map((w) => ({
        index: w.index,
        start: w.start,
        end: w.end,
        dev: w.data.devs.find((d) => d.userId === userId),
      }));
    }
    return [...map.entries()].map(([userId, v]) => ({ userId, ...v }));
  }, [data]);

  if (isLoading || !data) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Fechando o mês do time Tech…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm capitalize text-muted-foreground">{monthLabel}</p>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          onClick={() => refetch()}
          disabled={isFetching}
          title="Atualizar dados"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Resumo do mês · Tech{' '}
            <span className="text-sm font-normal capitalize text-muted-foreground">({monthLabel})</span>
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Soma de todas as semanas do mês, considerando os check-outs registrados.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <SummaryTile
            label="Tarefas concluídas"
            value={data.monthDone}
            total={data.monthTotal}
            icon={<CheckSquare className="h-3.5 w-3.5" />}
          />
          <SummaryTile
            label="Subtarefas concluídas"
            value={data.monthSubtasksDone}
            total={data.monthSubtasksTotal}
            icon={<ListChecks className="h-3.5 w-3.5" />}
          />
          <div className="rounded-lg border bg-card p-3">
            <p className="mb-1 text-xs text-muted-foreground">Pendências do mês</p>
            <p className="text-2xl font-semibold tabular-nums">
              <span className={data.monthNotDone > 0 ? 'text-destructive' : 'text-emerald-600'}>
                {data.monthNotDone}
              </span>
              <span className="text-base text-muted-foreground"> não feitas</span>
            </p>
            <p className="text-xs text-muted-foreground">{data.monthInProgress} em andamento</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Check-outs por developer · Tech</CardTitle>
          <p className="text-xs text-muted-foreground">
            Escolha a semana de cada developer; os dias abrem em dropdown com as tarefas do diário.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {devs.length === 0 && (
            <p className="py-2 text-sm text-muted-foreground">Nenhum developer com registro neste mês.</p>
          )}
          {devs.map((d) => (
            <DevMonthBlock key={d.userId} name={d.name} weeks={d.weeks} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
