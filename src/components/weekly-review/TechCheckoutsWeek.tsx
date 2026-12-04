// Compilado da semana do time TECH (developers): uma linha por dev, um card
// por dia útil (seg–sex) com as tarefas do check-out daquele dia (feitas/não
// feitas + extras) listadas DIRETAMENTE no card, mais o card com o total da
// semana. Mesmo visual do SdrCheckoutsWeek, mas o dev não tem meta comercial:
// o acompanhamento é por tarefas.
import { useState } from 'react';
import { CheckSquare, ChevronDown, ChevronRight, Clock, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DevDayVM, DevTaskVM, DevWeekVM } from '@/hooks/useWeeklyTech';
import { shortForecast } from '@/lib/devSubtasks';

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${WEEKDAY[d.getDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function TaskLine({
  task,
  expandable = false,
  expanded = true,
  onToggle,
}: {
  task: DevTaskVM;
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div className="flex items-start gap-1.5 text-xs">
      {expandable && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={expanded ? 'Recolher subtarefas' : 'Expandir subtarefas'}
          className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
        >
          {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
      )}
      {task.status === 'done' ? (
        <CheckSquare className="mt-0.5 h-3 w-3 shrink-0 text-green-500" />
      ) : task.status === 'in_progress' ? (
        <Clock className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
      ) : (
        <Square
          className={`mt-0.5 h-3 w-3 shrink-0 ${
            task.status === 'not_done' ? 'text-destructive' : 'text-muted-foreground'
          }`}
        />
      )}
      <span
        className={`flex-1 ${task.status === 'not_done' ? 'text-muted-foreground' : ''}`}
        title={task.title}
      >
        {task.title}
      </span>
      {task.status === 'in_progress' && task.forecastDate && (
        <span
          className="shrink-0 rounded border border-amber-500/40 px-1 text-[10px] text-amber-700"
          title={
            task.forecastHistory.length > 0
              ? `Previsão editada. Antes: ${task.forecastHistory.map(shortForecast).join(' → ')}`
              : 'Previsão de conclusão'
          }
        >
          {shortForecast(task.forecastDate)}
          {task.forecastHistory.length > 0 && ' ✎'}
        </span>
      )}
      {task.isExtra && (
        <span className="shrink-0 rounded border px-1 text-[10px] text-muted-foreground">Extra</span>
      )}
    </div>
  );
}

// O recorte do dia, aninhado sob a tarefa: é o que transforma "melhoria da
// automação" em algo que o gestor consegue ler na semanal.
export function SubtaskLines({ task }: { task: DevTaskVM }) {
  if (task.subtasks.length === 0) return null;
  return (
    <div className="ml-4 space-y-0.5 border-l pl-2">
      {task.subtasks.map((s) => (
        <div key={s.id} className="flex items-start gap-1 text-[11px]">
          <span className={`mt-px shrink-0 ${s.done ? 'text-green-500' : 'text-muted-foreground'}`}>
            {s.done ? '✓' : '·'}
          </span>
          <span className={s.done ? '' : 'text-muted-foreground'} title={s.title}>
            {s.title}
          </span>
        </div>
      ))}
    </div>
  );
}

// Um card de dia ou de semana: resumo feitas/total + a lista de tarefas
// sempre visível — o detalhe exato do diário, sem precisar de cliques.
function DayCard({
  title,
  badge,
  done,
  notDone,
  inProgress = 0,
  tasks,
  highlight,
  subtasksDone = 0,
  subtasksTotal = 0,
}: {
  title: string;
  badge?: string;
  done: number;
  notDone: number;
  inProgress?: number;
  tasks: DevTaskVM[];
  highlight?: boolean;
  subtasksDone?: number;
  subtasksTotal?: number;
}) {
  // "Em andamento" é um terceiro estado: precisa entrar no total, senão o
  // denominador some e o card mostra menos tarefas do que o dev registrou.
  const total = done + notDone + inProgress;
  const planned = tasks.filter((t) => t.status === 'planned').length;
  // Subtarefas começam expandidas: quem entra na semanal quer ver o recorte
  // do dia sem clicar. O set guarda apenas as tarefas RECOLHIDAS.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      className={`rounded-lg border p-2.5 text-left ${
        highlight ? 'border-2 border-primary/40 bg-primary/5' : 'bg-card'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={`text-xs font-medium capitalize ${highlight ? 'font-semibold uppercase tracking-wide' : ''}`}>
          {title}
        </span>
        {badge && (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
            {badge}
          </span>
        )}
      </div>
      <div className="space-y-1">
        {total > 0 ? (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground">Tarefas</span>
              <span className="shrink-0 tabular-nums">
                <span className={`font-semibold ${notDone === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {done}
                </span>
                <span className="text-xs text-muted-foreground"> / {total}</span>
                <span className="ml-1 text-[10px] text-muted-foreground">({pct}%)</span>
              </span>
            </div>
            {/* Barra de progresso: leitura imediata do dia sem contar linhas. */}
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${notDone === 0 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </>
        ) : planned > 0 ? (
          <p className="text-xs text-muted-foreground">{planned} planejada(s)</p>
        ) : (
          <p className="text-xs text-muted-foreground">Sem tarefas.</p>
        )}
        {inProgress > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted-foreground">Em andamento</span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-amber-700">{inProgress}</span>
          </div>
        )}
        {subtasksTotal > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted-foreground">Subtarefas</span>
            <span className="shrink-0 text-xs tabular-nums">
              <span
                className={`font-semibold ${
                  subtasksDone === subtasksTotal ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {subtasksDone}
              </span>
              <span className="text-muted-foreground"> / {subtasksTotal}</span>
            </span>
          </div>
        )}
        {tasks.length > 0 && (
          <div className="mt-1.5 space-y-1 border-t pt-1.5">
            {tasks.map((t, i) => {
              const key = `${t.id}:${i}`;
              const hasSubtasks = t.subtasks.length > 0;
              const expanded = !collapsed.has(key);
              return (
                <div key={key} className="space-y-0.5">
                  <TaskLine
                    task={t}
                    expandable={hasSubtasks}
                    expanded={expanded}
                    onToggle={() => toggle(key)}
                  />
                  {hasSubtasks && expanded && <SubtaskLines task={t} />}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function dayBadge(day: DevDayVM): string | undefined {
  if (!day.hasLog) return 'sem check-in';
  if (!day.hasCheckout) return 'sem check-out';
  return undefined;
}

export function TechCheckoutsWeek({
  devs,
  title = 'Check-outs da semana · Tech',
  subtitle = 'As tarefas do diário de cada developer, dia a dia, e o total da semana.',
}: {
  devs: DevWeekVM[];
  title?: string;
  subtitle?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {devs.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">
            Nenhum developer com registro nesta semana.
          </p>
        )}
        {devs.map((dev) => (
          <div key={dev.userId}>
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-semibold">{dev.name}</p>
              {/* Métricas da semana: valores congelados nos check-outs, não
                  recalculados — mostram o que a pessoa fechou em cada dia. */}
              {dev.metrics.map((m) => (
                <span
                  key={m.metricSource}
                  className="rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground"
                >
                  {m.label}{' '}
                  <span
                    className={`font-semibold tabular-nums ${
                      m.weekTarget !== null && m.weekTotal < m.weekTarget
                        ? 'text-destructive'
                        : 'text-foreground'
                    }`}
                  >
                    {m.weekTotal}
                  </span>
                  {m.weekTarget !== null && <span> / {m.weekTarget}</span>}
                </span>
              ))}
            </div>
            <div className="grid items-start gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {dev.days.map((day) => (
                <DayCard
                  key={day.logDate}
                  title={dayLabel(day.logDate)}
                  badge={dayBadge(day)}
                  done={day.doneCount}
                  notDone={day.notDoneCount}
                  inProgress={day.inProgressCount}
                  tasks={day.tasks}
                  subtasksDone={day.subtasksDone}
                  subtasksTotal={day.subtasksTotal}
                />
              ))}
              {/* Total da semana — destacado, fecha a linha de cards do dev.
                  Só o resumo numérico: as tarefas já estão nos cards dos dias. */}
              <DayCard
                title="Semana"
                done={dev.weekDone}
                notDone={dev.weekNotDone}
                inProgress={dev.weekInProgress}
                tasks={[]}
                subtasksDone={dev.weekSubtasksDone}
                subtasksTotal={dev.weekSubtasksTotal}
                highlight
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
