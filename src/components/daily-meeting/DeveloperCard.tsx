// Corpo da tela do Developer na reunião diária.
//
// O dev não tem meta comercial: o acompanhamento é por TAREFAS. Esta tela
// espelha exatamente o que o dev registrou no dia (mesma fonte da aba
// Check-ins → visão geral):
//   - Check-in:  as tarefas planejadas para hoje + se acha que conclui + obs.
//   - Check-out: resumo (total/feitas/não feitas), detalhamento das tarefas,
//                tarefas extras, explicação e comentários.
// Em ambos os modos, lista as sugestões que o dev marcou como concluídas hoje.

import {
  Target,
  ListChecks,
  CheckSquare,
  Square,
  HelpCircle,
  Sparkles,
  Clock,
  Gauge,
} from 'lucide-react';
import { type DevMetricDay, devMetricLabel } from '@/lib/devMetricSources';
import { DevMetricAccountsTable } from '@/components/checkin/DevMetricAccountsTable';
import type { PersonEntry, MeetingMode, DeveloperSuggestionVM } from '@/hooks/useDailyMeeting';
import {
  type DevSubtask,
  TASK_STATUS_LABEL,
  previousForecast,
  shortForecast,
  subtaskProgress,
} from '@/lib/devSubtasks';

interface Props {
  entry: PersonEntry;
  mode: MeetingMode;
}

// Recorte do dia dentro do tema da tarefa. No check-in aparece como plano
// ("o que vou fazer hoje nessa tarefa"); no check-out, com o que saiu.
function SubtaskList({ subtasks, showStatus }: { subtasks: DevSubtask[]; showStatus: boolean }) {
  if (!subtasks || subtasks.length === 0) return null;
  return (
    <div className="ml-6 mt-1 space-y-0.5 border-l-2 border-border pl-3">
      {subtasks.map((s) => (
        <div key={s.id} className="flex items-center gap-2 text-xs">
          {showStatus ? (
            s.done ? (
              <CheckSquare className="h-3 w-3 shrink-0 text-green-500" />
            ) : (
              <Square className="h-3 w-3 shrink-0 text-muted-foreground" />
            )
          ) : (
            <Square className="h-3 w-3 shrink-0 text-muted-foreground" />
          )}
          <span className={showStatus && !s.done ? 'text-muted-foreground' : ''}>{s.title}</span>
          {s.is_extra && (
            <span className="shrink-0 rounded border px-1 text-[9px] text-muted-foreground">extra</span>
          )}
          {s.carried_over && !s.is_extra && (
            <span className="shrink-0 rounded border border-amber-600/40 px-1 text-[9px] text-amber-600">
              de ontem
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// Nomes amigáveis das páginas (mesmo mapa da lista de sugestões).
const pageNames: Record<string, string> = {
  '/': 'Dashboard',
  '/planning': 'Planning',
  '/pipeline': 'Pipeline',
  '/calendar': 'Schedule',
  '/tasks': 'Tasks',
  '/team': 'Team',
  '/clients': 'Clients',
  '/commissions': 'Commissions',
  '/chat': 'AI Chat',
  '/settings': 'Settings',
};

// Métricas da pessoa — somam todas as contas, então aparecem uma vez por dev.
function DevMetrics({ metrics }: { metrics: DevMetricDay[] }) {
  if (!metrics || metrics.length === 0) return null;
  return (
    <section className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Gauge className="h-4 w-4" />
        Métricas acompanhadas
        <span className="text-xs font-normal text-muted-foreground">
          (declaradas pelo time, 4 contas)
        </span>
      </p>
      <div className="space-y-1">
        {metrics.map((m) => {
          const below = m.resolved && m.target !== null && m.value < m.target;
          return (
            <div key={m.id} className="rounded-lg bg-muted px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="flex-1">{devMetricLabel(m)}</span>
                {m.resolved ? (
                  <span className={`shrink-0 font-semibold tabular-nums ${below ? 'text-destructive' : ''}`}>
                    {m.value}
                    {m.target !== null && (
                      <span className="text-xs font-normal text-muted-foreground"> / {m.target}</span>
                    )}
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-destructive">sem cálculo</span>
                )}
              </div>
              {/* Leads validados vem por conta e pede tabela; as demais
                  métricas continuam como linhas pessoa/valor. */}
              {m.accounts ? (
                <DevMetricAccountsTable accounts={m.accounts} />
              ) : m.breakdown.length > 0 ? (
                <div className="mt-1 space-y-0.5 border-t pt-1">
                  {m.breakdown.map((c) => (
                    <div key={c.userId} className="flex items-center gap-2 text-[11px]">
                      <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                      <span className="shrink-0 tabular-nums">{c.value}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ResolvedSuggestions({ suggestions }: { suggestions: DeveloperSuggestionVM[] }) {
  if (!suggestions || suggestions.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Sparkles className="h-4 w-4 text-green-500" />
        Sugestões concluídas hoje
        <span className="rounded-full bg-green-500/15 px-2 text-xs font-semibold text-green-600">
          {suggestions.length}
        </span>
      </p>
      <div className="space-y-1">
        {suggestions.map((s) => (
          <div
            key={s.id}
            className="flex items-start gap-2 rounded-lg border border-green-500/20 bg-green-500/5 px-3 py-2 text-sm"
          >
            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
            <span className="flex-1">{s.content}</span>
            <span className="shrink-0 rounded border px-1.5 text-[10px] text-muted-foreground">
              {pageNames[s.pageRoute] ?? s.pageRoute}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeveloperCard({ entry, mode }: Props) {
  const dev = entry.developer;

  if (!dev) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl bg-muted/60 p-5 text-muted-foreground">
        Sem dados de check-in/check-out para esta pessoa.
      </div>
    );
  }

  const { tasks, doneCount, notDoneCount, plannedTasks, resolvedSuggestions, metrics } = dev;
  const regularTasks = tasks.filter((t) => !t.isExtra);
  const extraTasks = tasks.filter((t) => t.isExtra);
  const total = tasks.length;
  // notDoneCount agrega tudo que não fechou; aqui separamos o laranja do vermelho.
  const inProgressCount = tasks.filter((t) => t.status === 'in_progress').length;
  const openCount = Math.max(0, notDoneCount - inProgressCount);

  // ----- Check-in: o que o dev planejou para hoje -------------------------
  if (mode === 'checkin') {
    return (
      <div className="flex-1 space-y-5 overflow-auto">
        <section className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-medium">
            <ListChecks className="h-4 w-4" />
            Tarefas do dia
          </p>
          {plannedTasks.length > 0 ? (
            <div className="space-y-1">
              {plannedTasks.map((t) => (
                <div key={t.id} className="rounded-lg bg-muted px-3 py-2 text-sm">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 shrink-0 text-primary" />
                    <span>{t.title}</span>
                    <div className="ml-auto flex shrink-0 items-center gap-1.5">
                      {t.subtasks.length > 0 && (
                        <span className="rounded border px-1.5 text-[10px] text-muted-foreground">
                          {t.subtasks.length} subtarefa{t.subtasks.length > 1 ? 's' : ''}
                        </span>
                      )}
                      {t.forecastDate && (
                        <span
                          className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
                          title={
                            t.forecastHistory.length > 0
                              ? `Previsão editada. Antes: ${t.forecastHistory.map(shortForecast).join(' → ')}`
                              : 'Previsão de conclusão'
                          }
                        >
                          <Clock className="h-3 w-3" />
                          até {shortForecast(t.forecastDate)}
                          {t.forecastHistory.length > 0 && (
                            <span className="font-medium">
                              · antes {shortForecast(previousForecast(t.forecastHistory))}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <SubtaskList subtasks={t.subtasks} showStatus={false} />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {dev.checkedIn
                ? 'Nenhuma tarefa selecionada no check-in.'
                : 'Sem check-in registrado hoje.'}
            </div>
          )}
        </section>

        {/* O direcionamento do gestor NÃO é exibido aqui: a Reunião Diária é
            projetada para o time todo, e o direcionamento é combinado entre
            gestor e pessoa. Segue gravado em daily_checkin_settings/log e
            visível nas telas de check-in — só não aparece na reunião. */}

        {entry.managerGuidance.answers.length > 0 && (
          <section className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <HelpCircle className="h-4 w-4" />
              Perguntas do gestor
            </p>
            <div className="space-y-2">
              {entry.managerGuidance.answers.map((qa, i) => (
                <div key={i} className="rounded-lg bg-accent/50 p-3">
                  <p className="text-sm font-medium">{qa.question}</p>
                  <p className="mt-1 text-sm text-muted-foreground">"{qa.answer}"</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* "Acredita que conclui as tarefas?" (checkin_can_achieve) NÃO é
            exibido aqui, pelo mesmo motivo do direcionamento acima: é uma
            autoavaliação da pessoa, não um dado para apresentar ao time
            inteiro. Continua gravado em daily_checkin_logs e visível na aba
            Check-ins — só não aparece na reunião. */}

        {dev.checkinObservation && (
          <section className="space-y-2">
            <p className="text-sm font-medium">Observações</p>
            <div className="rounded-lg bg-muted p-3 text-sm italic">"{dev.checkinObservation}"</div>
          </section>
        )}

        <DevMetrics metrics={metrics} />

        <ResolvedSuggestions suggestions={resolvedSuggestions} />
      </div>
    );
  }

  // ----- Check-out: o que o dev entregou hoje -----------------------------
  // O aviso de "check-out pendente" já aparece no selo ao lado do nome
  // (PersonHeader); não repetimos um banner aqui.
  return (
    <div className="flex-1 space-y-5 overflow-auto">
      {/* Resumo das tarefas */}
      <section className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Target className="h-4 w-4" />
          Resumo das tarefas
        </p>
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-lg bg-muted p-3 text-center">
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="text-lg font-semibold">{total}</div>
          </div>
          <div className="rounded-lg bg-green-500/10 p-3 text-center">
            <CheckSquare className="mx-auto mb-1 h-4 w-4 text-green-500" />
            <div className="text-xs text-muted-foreground">Feitas</div>
            <div className="text-lg font-semibold text-green-600">{doneCount}</div>
          </div>
          <div
            className={`rounded-lg p-3 text-center ${
              inProgressCount > 0 ? 'bg-amber-500/10' : 'bg-muted'
            }`}
          >
            <Clock className="mx-auto mb-1 h-4 w-4 text-muted-foreground" />
            <div className="text-xs text-muted-foreground">Em andamento</div>
            <div className={`text-lg font-semibold ${inProgressCount > 0 ? 'text-amber-600' : ''}`}>
              {inProgressCount}
            </div>
          </div>
          <div
            className={`rounded-lg p-3 text-center ${
              openCount > 0 ? 'bg-destructive/10' : 'bg-muted'
            }`}
          >
            <Square className="mx-auto mb-1 h-4 w-4 text-muted-foreground" />
            <div className="text-xs text-muted-foreground">Não feitas</div>
            <div className={`text-lg font-semibold ${openCount > 0 ? 'text-destructive' : ''}`}>
              {openCount}
            </div>
          </div>
        </div>
      </section>

      {/* Detalhamento */}
      <section className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <ListChecks className="h-4 w-4" />
          Detalhamento
        </p>
        {/* Sem check-out ainda, mostramos o que foi PLANEJADO de manhã — com as
            subtarefas e a previsão. Antes a tela ficava vazia até alguém fechar
            o dia, escondendo justamente o prazo que a reunião precisa discutir. */}
        {regularTasks.length === 0 && extraTasks.length === 0 && plannedTasks.length > 0 ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Check-out ainda não feito — abaixo, o planejado no check-in.
            </p>
            {plannedTasks.map((t) => (
              <div key={t.id} className="rounded-lg bg-muted px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <Square className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span>{t.title}</span>
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    {t.subtasks.length > 0 && (
                      <span className="rounded border px-1.5 text-[10px] text-muted-foreground">
                        {t.subtasks.length} subtarefa{t.subtasks.length > 1 ? 's' : ''}
                      </span>
                    )}
                    {t.forecastDate && (
                      <span
                        className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
                        title={
                          t.forecastHistory.length > 0
                            ? `Previsão editada. Antes: ${t.forecastHistory.map(shortForecast).join(' → ')}`
                            : 'Previsão de conclusão'
                        }
                      >
                        <Clock className="h-3 w-3" />
                        até {shortForecast(t.forecastDate)}
                        {t.forecastHistory.length > 0 && (
                          <span className="font-medium">
                            · antes {shortForecast(previousForecast(t.forecastHistory))}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
                <SubtaskList subtasks={t.subtasks} showStatus={false} />
              </div>
            ))}
          </div>
        ) : regularTasks.length === 0 && extraTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            Nenhuma tarefa registrada no check-out.
          </div>
        ) : (
          <div className="space-y-1">
            {regularTasks.map((task) => {
              const prog = subtaskProgress(task.subtasks);
              return (
                <div
                  key={task.id}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    task.status === 'in_progress'
                      ? 'border border-amber-500/30 bg-amber-500/10'
                      : 'bg-muted'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {task.status === 'done' ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-green-500" />
                    ) : (
                      <Square
                        className={`h-4 w-4 shrink-0 ${
                          task.status === 'in_progress' ? 'text-amber-600' : 'text-destructive'
                        }`}
                      />
                    )}
                    <span className={task.status === 'not_done' ? 'text-muted-foreground' : ''}>
                      {task.title}
                    </span>
                    <div className="ml-auto flex items-center gap-1.5">
                      {prog.total > 0 && (
                        <span
                          className="rounded border px-1.5 text-[10px] tabular-nums text-muted-foreground"
                          title="Subtarefas concluídas"
                        >
                          {prog.label}
                        </span>
                      )}
                      {task.status === 'done' && (task.startTime || task.endTime) && (
                        <span
                          className="inline-flex items-center gap-1 rounded border px-1.5 text-[10px] text-muted-foreground"
                          title="Horário previsto para conclusão"
                        >
                          <Clock className="h-3 w-3" />
                          {task.startTime ?? '--:--'}–{task.endTime ?? '--:--'}
                        </span>
                      )}
                      {task.status === 'in_progress' && task.forecastDate && (
                        <span
                          className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
                          title={
                            task.forecastHistory.length > 0
                              ? `Previsão editada. Antes: ${task.forecastHistory.map(shortForecast).join(' → ')}`
                              : 'Previsão de conclusão'
                          }
                        >
                          <Clock className="h-3 w-3" />
                          {shortForecast(task.forecastDate)}
                          {task.forecastHistory.length > 0 && (
                            <span className="font-medium">
                              · antes {shortForecast(previousForecast(task.forecastHistory))}
                            </span>
                          )}
                        </span>
                      )}
                      <span
                        className={`rounded border px-1.5 text-[10px] ${
                          task.status === 'done'
                            ? 'text-green-600'
                            : task.status === 'in_progress'
                              ? 'text-amber-700'
                              : 'text-destructive'
                        }`}
                      >
                        {TASK_STATUS_LABEL[task.status]}
                      </span>
                    </div>
                  </div>
                  <SubtaskList subtasks={task.subtasks} showStatus />
                </div>
              );
            })}
            {extraTasks.length > 0 && (
              <>
                <div className="mt-2 text-xs text-muted-foreground">Tarefas extras:</div>
                {extraTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm"
                  >
                    <CheckSquare className="h-4 w-4 shrink-0 text-green-500" />
                    <span>{task.title}</span>
                    <span className="ml-auto rounded border px-1.5 text-[10px]">Extra</span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </section>

      {dev.checkoutDifferenceExplanation && (
        <section className="space-y-2">
          <p className="text-sm font-medium">Explicação</p>
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm">
            {dev.checkoutDifferenceExplanation}
          </div>
        </section>
      )}

      {dev.checkoutComments && (
        <section className="space-y-2">
          <p className="text-sm font-medium">Comentários</p>
          <div className="rounded-lg bg-muted p-3 text-sm italic">"{dev.checkoutComments}"</div>
        </section>
      )}

      {/* As métricas aparecem nos DOIS modos: no check-in valem como meta do
          dia, no check-out como resultado. Elas não dependem do check-out
          desta pessoa — somam o que o time declarou. */}
      <DevMetrics metrics={metrics} />

      <ResolvedSuggestions suggestions={resolvedSuggestions} />
    </div>
  );
}
