import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Sun, Moon, Target, ListChecks, MessageSquare, Check, X, HelpCircle, Calendar, Users, Activity, CheckSquare, Square } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
// A data do log é uma string "yyyy-MM-dd". new Date(str) a lê como meia-noite
// UTC, que em Brasília cai no dia anterior às 21h; fromISODate lê como dia
// local, que é o que a tela quer dizer.
import { fromISODate } from "@/lib/businessDays";
import { parseJsonField } from "@/lib/parseJsonField";
import { DevMetricsPanel } from "./DevMetricsPanel";
import {
  type DevTaskStatus,
  TASK_STATUS_LABEL,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
  previousForecast,
  shortForecast,
  subtaskProgress,
} from "@/lib/devSubtasks";

interface CustomGoalTarget {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
}

interface CustomGoalAchieved {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  achieved: number;
}

interface DeveloperTaskAchieved {
  id: string;
  title: string;
  status: DevTaskStatus;
  is_extra?: boolean;
}

interface CheckinPriority {
  id: string;
  title: string;
  priority?: string;
  type?: string;
  selected?: boolean;
  subtasks?: unknown;
  forecast_date?: string | null;
  forecast_history?: unknown;
}

function isDeveloperTaskAchieved(
  entry: CustomGoalAchieved | DeveloperTaskAchieved,
): entry is DeveloperTaskAchieved {
  return 'status' in entry && typeof entry.id === "string" && typeof entry.title === "string";
}

interface CheckinLogData {
  id: string;
  /** Necessário para buscar as métricas do dia (elas não moram no log). */
  user_id?: string;
  log_date: string;
  checkin_at: string | null;
  checkout_at: string | null;
  checkin_can_achieve: boolean | null;
  checkin_observation: string | null;
  daily_revenue_target: number;
  daily_meetings_target: number;
  daily_orders_target?: number | null;
  checkout_revenue_achieved: number | null;
  checkout_meetings_achieved: number | null;
  checkout_comments: string | null;
  checkout_difference_explanation: string | null;
  custom_goals_targets: CustomGoalTarget[] | null;
  checkout_custom_goals_achieved: (CustomGoalAchieved | DeveloperTaskAchieved)[] | null;
  priorities: CheckinPriority[] | null;
  selected_funnel_stages: string[] | null;
  manager_direction: string | null;
  manager_question: string | null;
  manager_questions_answers?: Record<string, string> | null;
  client_name?: string;
}

interface CheckinPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: CheckinLogData | null;
  type: 'checkin' | 'checkout';
  stageName?: (stageId: string) => string;
}

// Detect if this is a developer checkin by checking priorities structure.
// Mesmo predicado do UnifiedCheckoutDialog e do CheckinEditDialog: o fluxo
// unificado grava `type: 'dev_task'`; o legado marcava `selected`.
function isDeveloperCheckin(log: CheckinLogData): boolean {
  const priorities = log.priorities || [];
  if (priorities.length === 0) return false;
  return priorities.some((p) => p.type === 'dev_task' || 'selected' in p);
}

// Check if checkout data contains developer tasks
function isDeveloperCheckout(log: CheckinLogData): boolean {
  const achieved = parseJsonField<CustomGoalAchieved | DeveloperTaskAchieved>(log.checkout_custom_goals_achieved);
  if (achieved.length === 0) return isDeveloperCheckin(log);
  return achieved.some((item) => 'status' in item && (item.status === 'done' || item.status === 'not_done'));
}

export function CheckinPreviewDialog({
  open,
  onOpenChange,
  log,
  type,
  stageName = (id) => id
}: CheckinPreviewDialogProps) {
  if (!log) return null;

  const customGoalsTargets = parseJsonField<CustomGoalTarget>(log.custom_goals_targets);
  const customGoalsAchieved = parseJsonField<CustomGoalAchieved | DeveloperTaskAchieved>(log.checkout_custom_goals_achieved);
  const priorities = log.priorities || [];
  const selectedStages = parseJsonField<string>(log.selected_funnel_stages);

  const isDevCheckin = isDeveloperCheckin(log);
  const isDevCheckout = isDeveloperCheckout(log);

  const formatValue = (value: number, type: string) => {
    if (type === 'currency') {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
    }
    if (type === 'percentage') return `${value}%`;
    return Math.round(value).toString();
  };

  const getAchievementBadge = (achieved: number | null, target: number) => {
    if (achieved === null) return null;
    if (target === 0) return null;
    const ratio = achieved / target;
    if (ratio >= 1) return <Badge className="bg-green-500">100%+</Badge>;
    if (ratio >= 0.7) return <Badge className="bg-yellow-500">{Math.round(ratio * 100)}%</Badge>;
    return <Badge variant="destructive">{Math.round(ratio * 100)}%</Badge>;
  };

  const renderDeveloperCheckinView = () => {
    // No fluxo unificado, estar em `priorities` já significa selecionada — só o
    // fluxo legado gravava as não escolhidas com selected=false.
    const isUnselected = (p: CheckinPriority) => p.selected !== undefined && !p.selected;
    const selectedTasks = priorities.filter((p) => !isUnselected(p));
    const managerQuestionsAnswers = log.manager_questions_answers;

    return (
      <>
        {/* Developer Tasks */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <ListChecks className="h-4 w-4" />
            Tarefas do Dia
          </Label>
          {selectedTasks.length > 0 ? (
            <div className="space-y-1">
              {selectedTasks.map((task) => {
                const subs = parseSubtasks(task.subtasks);
                return (
                  <div key={task.id} className="text-sm bg-muted rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <CheckSquare className="h-4 w-4 text-primary shrink-0" />
                      <span>{task.title}</span>
                      {subs.length > 0 && (
                        <span className="ml-auto shrink-0 rounded border px-1.5 text-[10px] text-muted-foreground">
                          {subs.length} subtarefa{subs.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    {subs.length > 0 && (
                      <div className="ml-6 mt-1 space-y-0.5 border-l-2 border-border pl-3">
                        {subs.map((s) => (
                          <div key={s.id} className="text-xs text-muted-foreground">· {s.title}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">Nenhuma tarefa selecionada</div>
          )}

          {/* Unselected tasks */}
          {priorities.filter(isUnselected).length > 0 && (
            <div className="space-y-1 mt-2">
              <div className="text-xs text-muted-foreground">Não selecionadas:</div>
              {priorities.filter(isUnselected).map((task) => (
                <div key={task.id} className="flex items-center gap-2 text-sm text-muted-foreground px-3 py-1">
                  <Square className="h-4 w-4 shrink-0" />
                  <span>{task.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Manager Direction */}
        {log.manager_direction && (
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4" />
              Direcionamento do Gestor
            </Label>
            <div className="bg-primary/10 border border-primary/20 rounded-lg p-3 text-sm">
              {log.manager_direction}
            </div>
          </div>
        )}

        {/* Manager Questions & Answers */}
        {managerQuestionsAnswers && Object.keys(managerQuestionsAnswers).length > 0 && (
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4" />
              Perguntas do Gestor
            </Label>
            <div className="space-y-2">
              {Object.entries(managerQuestionsAnswers).map(([question, answer]) => (
                <div key={question} className="bg-accent/50 rounded-lg p-3">
                  <p className="text-sm font-medium">{question}</p>
                  <p className="text-sm text-muted-foreground mt-1">"{answer}"</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Legacy single manager question */}
        {log.manager_question && !managerQuestionsAnswers && (
          <div className="space-y-2 bg-accent/50 rounded-lg p-3">
            <Label className="text-sm font-medium">Pergunta do Gestor:</Label>
            <p className="text-sm text-muted-foreground italic">"{log.manager_question}"</p>
          </div>
        )}

        {/* Can Achieve Response */}
        <div className="space-y-2">
          <Label>Consegue completar as tarefas?</Label>
          <div className="flex items-center gap-2">
            {log.checkin_can_achieve === true && (
              <Badge className="bg-green-500 gap-1"><Check className="h-3 w-3" />Sim</Badge>
            )}
            {log.checkin_can_achieve === false && (
              <Badge variant="destructive" className="gap-1"><X className="h-3 w-3" />Não</Badge>
            )}
            {log.checkin_can_achieve === null && (
              <Badge variant="secondary" className="gap-1"><HelpCircle className="h-3 w-3" />Talvez</Badge>
            )}
          </div>
        </div>

        {/* Observation */}
        {log.checkin_observation && (
          <div className="space-y-2">
            <Label>Observações</Label>
            <div className="bg-muted rounded-lg p-3 text-sm italic">
              "{log.checkin_observation}"
            </div>
          </div>
        )}

        <DevMetricsPanel userId={log.user_id} logDate={log.log_date} />
      </>
    );
  };

  const renderDeveloperCheckoutView = () => {
    // Só tarefas: as métricas do dev vivem fora do log por conta.
    const devTasks = customGoalsAchieved.filter(isDeveloperTaskAchieved);
    const regularTasks = devTasks.filter(t => !t.is_extra);
    const extraTasks = devTasks.filter(t => t.is_extra);
    const doneTasks = devTasks.filter(t => parseTaskStatus(t.status) === 'done');
    const inProgressTasks = devTasks.filter(t => parseTaskStatus(t.status) === 'in_progress');
    const notDoneTasks = devTasks.filter(t => parseTaskStatus(t.status) === 'not_done');

    return (
      <>
        {/* Summary */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <Target className="h-4 w-4" />
            Resumo das Tarefas
          </Label>
          <div className="grid grid-cols-4 gap-2">
            <div className="bg-muted rounded-lg p-3 text-center">
              <div className="text-xs text-muted-foreground">Total</div>
              <div className="font-semibold text-lg">{devTasks.length}</div>
            </div>
            <div className="bg-green-500/10 rounded-lg p-3 text-center">
              <CheckSquare className="h-4 w-4 mx-auto mb-1 text-green-500" />
              <div className="text-xs text-muted-foreground">Feitas</div>
              <div className="font-semibold text-lg text-green-600">{doneTasks.length}</div>
            </div>
            <div className={`rounded-lg p-3 text-center ${inProgressTasks.length > 0 ? 'bg-amber-500/10' : 'bg-muted'}`}>
              <Square className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
              <div className="text-xs text-muted-foreground">Em andamento</div>
              <div className={`font-semibold text-lg ${inProgressTasks.length > 0 ? 'text-amber-600' : ''}`}>{inProgressTasks.length}</div>
            </div>
            <div className={`rounded-lg p-3 text-center ${notDoneTasks.length > 0 ? 'bg-destructive/10' : 'bg-muted'}`}>
              <Square className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
              <div className="text-xs text-muted-foreground">Não feitas</div>
              <div className={`font-semibold text-lg ${notDoneTasks.length > 0 ? 'text-destructive' : ''}`}>{notDoneTasks.length}</div>
            </div>
          </div>
        </div>

        {/* Task List */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <ListChecks className="h-4 w-4" />
            Detalhamento
          </Label>
          <div className="space-y-1">
            {regularTasks.map((task) => {
              const subs = parseSubtasks(task.subtasks);
              const prog = subtaskProgress(subs);
              const status = parseTaskStatus(task.status);
              const forecast = task.forecast_date;
              const forecastHistory = parseForecastHistory(task.forecast_history);
              return (
                <div
                  key={task.id}
                  className={`text-sm rounded-lg px-3 py-2 ${
                    status === 'in_progress' ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-muted'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {status === 'done' ? (
                      <CheckSquare className="h-4 w-4 text-green-500 shrink-0" />
                    ) : (
                      <Square
                        className={`h-4 w-4 shrink-0 ${
                          status === 'in_progress' ? 'text-amber-600' : 'text-destructive'
                        }`}
                      />
                    )}
                    <span className={status === 'not_done' ? 'text-muted-foreground' : ''}>{task.title}</span>
                    <div className="ml-auto flex items-center gap-1.5">
                      {prog.total > 0 && (
                        <Badge variant="secondary" className="text-[10px] tabular-nums">{prog.label}</Badge>
                      )}
                      {status === 'in_progress' && forecast && (
                        <Badge
                          variant="outline"
                          className="text-[10px] text-amber-700 border-amber-500/40"
                          title={
                            forecastHistory.length > 0
                              ? `Previsão editada. Antes: ${forecastHistory.map(shortForecast).join(' → ')}`
                              : undefined
                          }
                        >
                          até {shortForecast(forecast)}
                          {forecastHistory.length > 0 &&
                            ` · antes ${shortForecast(previousForecast(forecastHistory))}`}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          status === 'done'
                            ? 'text-green-600'
                            : status === 'in_progress'
                              ? 'text-amber-700'
                              : 'text-destructive'
                        }`}
                      >
                        {TASK_STATUS_LABEL[status]}
                      </Badge>
                    </div>
                  </div>
                  {subs.length > 0 && (
                    <div className="ml-6 mt-1 space-y-0.5 border-l-2 border-border pl-3">
                      {subs.map((s) => (
                        <div key={s.id} className={`text-xs ${s.done ? '' : 'text-muted-foreground'}`}>
                          {s.done ? '✓' : '·'} {s.title}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {extraTasks.length > 0 && (
              <>
                <div className="text-xs text-muted-foreground mt-2">Tarefas extras:</div>
                {extraTasks.map((task) => (
                  <div key={task.id} className="flex items-center gap-2 text-sm bg-primary/5 rounded-lg px-3 py-2">
                    <CheckSquare className="h-4 w-4 text-green-500 shrink-0" />
                    <span>{task.title}</span>
                    <Badge variant="outline" className="ml-auto text-[10px]">Extra</Badge>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>


        {/* Difference Explanation */}
        {log.checkout_difference_explanation && (
          <div className="space-y-2">
            <Label>Explicação</Label>
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-sm">
              {log.checkout_difference_explanation}
            </div>
          </div>
        )}

        {/* Comments */}
        {log.checkout_comments && (
          <div className="space-y-2">
            <Label>Comentários</Label>
            <div className="bg-muted rounded-lg p-3 text-sm italic">
              "{log.checkout_comments}"
            </div>
          </div>
        )}

        <DevMetricsPanel userId={log.user_id} logDate={log.log_date} />
      </>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {type === 'checkin' ? (
              <>
                <Sun className="h-5 w-5 text-primary" />
                Check-in - {format(fromISODate(log.log_date), "dd 'de' MMMM", { locale: ptBR })}
              </>
            ) : (
              <>
                <Moon className="h-5 w-5 text-primary" />
                Check-out - {format(fromISODate(log.log_date), "dd 'de' MMMM", { locale: ptBR })}
              </>
            )}
          </DialogTitle>
          <DialogDescription>
            {log.client_name && (
              <Badge variant="outline" className="mt-1">{log.client_name}</Badge>
            )}
            {type === 'checkin' && log.checkin_at && (
              <span className="ml-2 text-muted-foreground">
                às {format(new Date(log.checkin_at), 'HH:mm')}
              </span>
            )}
            {type === 'checkout' && log.checkout_at && (
              <span className="ml-2 text-muted-foreground">
                às {format(new Date(log.checkout_at), 'HH:mm')}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {type === 'checkin' ? (
            isDevCheckin ? renderDeveloperCheckinView() : (
              <>
                {/* Sales Check-in View */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Target className="h-4 w-4" />
                    Metas do Dia
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Calendar className="h-4 w-4 mx-auto mb-1 text-primary" />
                      <div className="text-xs text-muted-foreground">Reuniões Marcadas</div>
                      <div className="font-semibold text-sm">{log.daily_meetings_target}</div>
                    </div>
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Target className="h-4 w-4 mx-auto mb-1 text-amber-500" />
                      <div className="text-xs text-muted-foreground">Leads Validados</div>
                      <div className="font-semibold text-sm">{log.daily_orders_target ?? 0}</div>
                    </div>
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Activity className="h-4 w-4 mx-auto mb-1 text-green-500" />
                      <div className="text-xs text-muted-foreground">Atividades</div>
                      <div className="font-semibold text-sm">{log.daily_revenue_target}</div>
                    </div>
                  </div>

                  {customGoalsTargets.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      {customGoalsTargets.map((goal) => (
                        <div key={goal.id} className="bg-muted rounded-lg p-3 text-center">
                          <div className="text-xs text-muted-foreground truncate">{goal.goal_name}</div>
                          <div className="font-semibold text-sm">
                            {formatValue(goal.daily_target, goal.goal_type)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selectedStages.length > 0 && (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <Activity className="h-4 w-4" />
                      Etapas Selecionadas
                    </Label>
                    <div className="flex flex-wrap gap-1">
                      {selectedStages.map((stageId) => (
                        <Badge key={stageId} variant="secondary" className="text-xs">
                          {stageName(stageId)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {priorities.length > 0 && (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <ListChecks className="h-4 w-4" />
                      Prioridades
                    </Label>
                    <div className="space-y-1">
                      {priorities.slice(0, 5).map((priority, index) => (
                        <div key={priority.id} className="flex items-center gap-2 text-sm">
                          <Badge variant="outline" className="w-6 h-6 rounded-full p-0 flex items-center justify-center">
                            {index + 1}
                          </Badge>
                          <span className="truncate">{priority.title}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {log.manager_direction && (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <MessageSquare className="h-4 w-4" />
                      Direcionamento do Gestor
                    </Label>
                    <div className="bg-primary/10 border border-primary/20 rounded-lg p-3 text-sm">
                      {log.manager_direction}
                    </div>
                  </div>
                )}

                {log.manager_question && (
                  <div className="space-y-2 bg-accent/50 rounded-lg p-3">
                    <Label className="text-sm font-medium">Pergunta do Gestor:</Label>
                    <p className="text-sm text-muted-foreground italic">"{log.manager_question}"</p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label>Consegue atingir a meta?</Label>
                  <div className="flex items-center gap-2">
                    {log.checkin_can_achieve === true && (
                      <Badge className="bg-green-500 gap-1"><Check className="h-3 w-3" />Sim</Badge>
                    )}
                    {log.checkin_can_achieve === false && (
                      <Badge variant="destructive" className="gap-1"><X className="h-3 w-3" />Não</Badge>
                    )}
                    {log.checkin_can_achieve === null && (
                      <Badge variant="secondary" className="gap-1"><HelpCircle className="h-3 w-3" />Talvez</Badge>
                    )}
                  </div>
                </div>

                {log.checkin_observation && (
                  <div className="space-y-2">
                    <Label>Observações</Label>
                    <div className="bg-muted rounded-lg p-3 text-sm italic">
                      "{log.checkin_observation}"
                    </div>
                  </div>
                )}
              </>
            )
          ) : (
            isDevCheckout ? renderDeveloperCheckoutView() : (
              <>
                {/* Sales Check-out View */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Target className="h-4 w-4" />
                    Resultados do Dia
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Calendar className="h-4 w-4 mx-auto mb-1 text-primary" />
                      <div className="text-xs text-muted-foreground">Reuniões Marcadas</div>
                      <div className="font-semibold text-sm flex items-center justify-center gap-1">
                        {log.checkout_meetings_achieved ?? 0}/{log.daily_meetings_target}
                        {getAchievementBadge(log.checkout_meetings_achieved, log.daily_meetings_target)}
                      </div>
                    </div>
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Activity className="h-4 w-4 mx-auto mb-1 text-green-500" />
                      <div className="text-xs text-muted-foreground">Atividades</div>
                      <div className="font-semibold text-sm flex items-center justify-center gap-1">
                        {log.checkout_revenue_achieved ?? 0}/{log.daily_revenue_target}
                        {getAchievementBadge(log.checkout_revenue_achieved, log.daily_revenue_target)}
                      </div>
                    </div>
                  </div>

                  {customGoalsAchieved.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      {customGoalsAchieved.filter((goal): goal is CustomGoalAchieved => 'achieved' in goal).map((goal) => (
                        <div key={goal.id} className="bg-muted rounded-lg p-3 text-center">
                          <div className="text-xs text-muted-foreground truncate">{goal.goal_name}</div>
                          <div className="font-semibold text-sm flex items-center justify-center gap-1">
                            {formatValue(goal.achieved, goal.goal_type)}/{formatValue(goal.daily_target, goal.goal_type)}
                            {getAchievementBadge(goal.achieved, goal.daily_target)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {log.checkout_difference_explanation && (
                  <div className="space-y-2">
                    <Label>Explicação das Diferenças</Label>
                    <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-sm">
                      {log.checkout_difference_explanation}
                    </div>
                  </div>
                )}

                {log.checkout_comments && (
                  <div className="space-y-2">
                    <Label>Comentários</Label>
                    <div className="bg-muted rounded-lg p-3 text-sm italic">
                      "{log.checkout_comments}"
                    </div>
                  </div>
                )}
              </>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
