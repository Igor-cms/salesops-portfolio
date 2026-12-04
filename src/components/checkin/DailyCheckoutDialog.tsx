import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Moon, Target, TrendingUp, TrendingDown, Minus, CheckCircle2, Activity, AlertTriangle, Clock, ListChecks, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { parseJsonField } from "@/lib/parseJsonField";
import { useActivitiesStatus, filterActivitiesByTypes } from "@/hooks/useActivitiesStatus";
import { useAuth } from "@/contexts/AuthContext";

interface CustomGoalTarget {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  is_pipedrive_linked?: boolean;
  pipedrive_metric_type?: string | null;
  pipedrive_activity_types?: string[];
}

interface DeveloperTask {
  id: string;
  title: string;
  status: 'done' | 'not_done';
  is_extra?: boolean;
}

interface DailyCheckoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  clientId: string;
  checkinLog: {
    id: string;
    log_date?: string;
    daily_revenue_target: number;
    daily_meetings_target: number;
    custom_goals_targets?: CustomGoalTarget[];
    selected_funnel_stages?: string[];
    activities_scheduled_for_day?: number;
    activities_overdue?: number;
    priorities?: Array<{ id: string; title: string; selected?: boolean }>;
  } | null;
  actuals: {
    meetings_scheduled: number;
    prospections: number;
    activities: number;
  };
  onComplete: () => void;
}

export function DailyCheckoutDialog({
  open,
  onOpenChange,
  userId,
  clientId,
  checkinLog,
  actuals,
  onComplete
}: DailyCheckoutDialogProps) {
  const { user } = useAuth();
  const [customGoalsAchieved, setCustomGoalsAchieved] = useState<Record<string, string>>({});
  const [comments, setComments] = useState("");
  const [differenceExplanation, setDifferenceExplanation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [developerTasks, setDeveloperTasks] = useState<DeveloperTask[]>([]);
  const [extraTaskTitle, setExtraTaskTitle] = useState("");

  const customGoalsTargets = parseJsonField<CustomGoalTarget>(checkinLog?.custom_goals_targets);

  // Detect developer from priorities structure
  useEffect(() => {
    if (open && checkinLog) {
      const priorities = checkinLog.priorities || [];
      const isDevCheckin = priorities.some((p) => 'selected' in p);
      setIsDeveloper(isDevCheckin);

      if (isDevCheckin) {
        // Initialize developer tasks from checkin priorities
        const tasks: DeveloperTask[] = priorities
          .filter((p) => p.selected)
          .map(p => ({
            id: p.id,
            title: p.title,
            status: 'done' as const,
          }));
        setDeveloperTasks(tasks);
      }
    }
  }, [open, checkinLog]);

  // Get activities status from Pipedrive (only for non-developers)
  const { 
    scheduledForDay, 
    overdue, 
    done, 
    notDone,
    totalToDo,
    totalDone,
    isLoading: activitiesLoading 
  } = useActivitiesStatus(clientId, isDeveloper ? undefined : user?.email);

  const activitiesNotDoneLeft = notDone.length;

  // Pre-fill with Pipedrive data when dialog opens (sales reps only)
  useEffect(() => {
    if (open && !isDeveloper) {
      const initialCustom: Record<string, string> = {};
      customGoalsTargets.forEach(goal => {
        if (goal.is_pipedrive_linked) {
          let value = 0;
          const types = goal.pipedrive_activity_types || [];
          
          if (goal.pipedrive_metric_type === 'activities_done') {
            value = types.length > 0 
              ? filterActivitiesByTypes(done, types).length 
              : done.length;
          } else if (goal.pipedrive_metric_type === 'activities_scheduled') {
            value = types.length > 0 
              ? filterActivitiesByTypes(scheduledForDay, types).length 
              : scheduledForDay.length;
          } else if (goal.pipedrive_metric_type === 'activities_overdue') {
            value = types.length > 0 
              ? filterActivitiesByTypes(overdue, types).length 
              : overdue.length;
          }
          initialCustom[goal.id] = value.toString();
        } else {
          initialCustom[goal.id] = "0";
        }
      });
      setCustomGoalsAchieved(initialCustom);
    }
  }, [open, done, scheduledForDay, overdue, isDeveloper]);

  const toggleTaskStatus = (taskId: string) => {
    setDeveloperTasks(prev => prev.map(t => 
      t.id === taskId ? { ...t, status: t.status === 'done' ? 'not_done' : 'done' } : t
    ));
  };

  const addExtraTask = () => {
    if (!extraTaskTitle.trim()) return;
    const newTask: DeveloperTask = {
      id: `extra-${Date.now()}`,
      title: extraTaskTitle.trim(),
      status: 'done',
      is_extra: true,
    };
    setDeveloperTasks(prev => [...prev, newTask]);
    setExtraTaskTitle("");
  };

  const removeExtraTask = (taskId: string) => {
    setDeveloperTasks(prev => prev.filter(t => t.id !== taskId));
  };

  const getPerformanceIcon = (achieved: number, target: number) => {
    if (target === 0) return <Minus className="h-4 w-4 text-muted-foreground" />;
    const ratio = achieved / target;
    if (ratio >= 1) return <TrendingUp className="h-4 w-4 text-green-500" />;
    if (ratio >= 0.7) return <Minus className="h-4 w-4 text-yellow-500" />;
    return <TrendingDown className="h-4 w-4 text-red-500" />;
  };

  const getPerformanceClass = (achieved: number, target: number) => {
    if (target === 0) return "text-muted-foreground";
    const ratio = achieved / target;
    if (ratio >= 1) return "text-green-500";
    if (ratio >= 0.7) return "text-yellow-500";
    return "text-red-500";
  };

  const hasGap = () => {
    if (isDeveloper) {
      return developerTasks.some(t => t.status === 'not_done');
    }
    const hasCustomGap = customGoalsTargets.some(goal => {
      const achieved = parseFloat(customGoalsAchieved[goal.id] || "0");
      return achieved < goal.daily_target;
    });
    return hasCustomGap || activitiesNotDoneLeft > 0;
  };

  const handleSubmit = async () => {
    if (!isDeveloper && activitiesNotDoneLeft > 0 && !differenceExplanation.trim()) {
      toast.error("Existem atividades não concluídas. Por favor, explique o que aconteceu.");
      return;
    }

    if (isDeveloper && hasGap() && !differenceExplanation.trim()) {
      toast.error("Existem tarefas não concluídas. Por favor, explique o que aconteceu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const logDate = checkinLog?.log_date || new Date().toISOString().split('T')[0];

      if (isDeveloper) {
        // Save developer tasks as checkout data
        const { error } = await supabase
          .from('daily_checkin_logs')
          .upsert({
            user_id: userId,
            client_id: clientId,
            log_date: logDate,
            checkout_at: new Date().toISOString(),
            checkout_comments: comments || null,
            checkout_difference_explanation: differenceExplanation || null,
            checkout_custom_goals_achieved: developerTasks,
          } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
            onConflict: 'user_id,client_id,log_date',
          });

        if (error) throw error;
      } else {
        // Sales rep checkout
        const customAchieved = customGoalsTargets.map(goal => ({
          id: goal.id,
          goal_name: goal.goal_name,
          goal_type: goal.goal_type,
          daily_target: goal.daily_target,
          achieved: parseFloat(customGoalsAchieved[goal.id] || "0"),
          is_pipedrive_linked: goal.is_pipedrive_linked || false,
        }));

        const { error } = await supabase
          .from('daily_checkin_logs')
          .upsert({
            user_id: userId,
            client_id: clientId,
            log_date: logDate,
            checkout_at: new Date().toISOString(),
            checkout_comments: comments || null,
            checkout_difference_explanation: differenceExplanation || null,
            checkout_custom_goals_achieved: customAchieved,
            checkout_orders_achieved: actuals.prospections,
            // Reuniões marcadas realizadas: contagem real do dia (antes não era
            // gravada → "Reuniões Marcadas" ficava 0 mesmo com meta configurada).
            checkout_meetings_achieved: actuals.meetings_scheduled,
            activities_done: done.length,
            activities_not_done_rescheduled: 0,
            activities_not_done_left_behind: activitiesNotDoneLeft,
          } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
            onConflict: 'user_id,client_id,log_date',
          });

        if (error) throw error;
      }

      toast.success("Check-out registrado com sucesso!");
      onComplete();
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving checkout:', error);
      toast.error("Erro ao salvar check-out");
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderDeveloperCheckout = () => {
    const regularTasks = developerTasks.filter(t => !t.is_extra);
    const extraTasks = developerTasks.filter(t => t.is_extra);
    const doneCount = developerTasks.filter(t => t.status === 'done').length;
    const notDoneCount = developerTasks.filter(t => t.status === 'not_done').length;

    return (
      <>
        {/* Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-muted rounded-lg p-3 text-center">
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="font-semibold text-lg">{developerTasks.length}</div>
          </div>
          <div className="bg-green-500/10 rounded-lg p-3 text-center">
            <CheckCircle2 className="h-4 w-4 mx-auto mb-1 text-green-500" />
            <div className="text-xs text-muted-foreground">Feitas</div>
            <div className="font-semibold text-lg text-green-600">{doneCount}</div>
          </div>
          <div className={`rounded-lg p-3 text-center ${notDoneCount > 0 ? 'bg-destructive/10' : 'bg-muted'}`}>
            <AlertTriangle className={`h-4 w-4 mx-auto mb-1 ${notDoneCount > 0 ? 'text-destructive' : 'text-muted-foreground'}`} />
            <div className="text-xs text-muted-foreground">Não feitas</div>
            <div className={`font-semibold text-lg ${notDoneCount > 0 ? 'text-destructive' : ''}`}>{notDoneCount}</div>
          </div>
        </div>

        {/* Task Checklist */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <ListChecks className="h-4 w-4" />
            Tarefas do Check-in
          </Label>
          <div className="space-y-2">
            {regularTasks.map((task) => (
              <div key={task.id} className="flex items-center gap-3 bg-muted rounded-lg px-3 py-2">
                <Checkbox
                  checked={task.status === 'done'}
                  onCheckedChange={() => toggleTaskStatus(task.id)}
                />
                {/* Sem risco no "não feita": a tarefa não foi cancelada, ficou
                    aberta — riscar sugere que ela morreu. */}
                <span className={`text-sm flex-1 ${task.status === 'not_done' ? 'text-muted-foreground' : ''}`}>
                  {task.title}
                </span>
                <Badge variant="outline" className={`text-[10px] ${task.status === 'done' ? 'text-green-600' : 'text-destructive'}`}>
                  {task.status === 'done' ? 'Feita' : 'Não feita'}
                </Badge>
              </div>
            ))}
          </div>
        </div>

        {/* Extra Tasks */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Tarefas extras realizadas
          </Label>
          {extraTasks.map((task) => (
            <div key={task.id} className="flex items-center gap-3 bg-primary/5 rounded-lg px-3 py-2">
              <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
              <span className="text-sm flex-1">{task.title}</span>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeExtraTask(task.id)}>
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input
              placeholder="Nome da tarefa extra..."
              value={extraTaskTitle}
              onChange={(e) => setExtraTaskTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addExtraTask()}
              className="h-9"
            />
            <Button variant="outline" size="sm" onClick={addExtraTask} disabled={!extraTaskTitle.trim()}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </>
    );
  };

  const renderSalesCheckout = () => (
    <>
      {/* Activities Summary */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Activity className="h-4 w-4" />
          Resumo de Atividades
        </Label>
        
        {activitiesLoading ? (
          <div className="text-sm text-muted-foreground">Carregando...</div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-muted rounded-lg p-3 text-center">
                <Clock className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                <div className="text-xs text-muted-foreground">Para Fazer</div>
                <div className="font-semibold text-lg">{totalToDo}</div>
              </div>
              <div className="bg-green-500/10 rounded-lg p-3 text-center">
                <CheckCircle2 className="h-4 w-4 mx-auto mb-1 text-green-500" />
                <div className="text-xs text-muted-foreground">Feitas</div>
                <div className="font-semibold text-lg text-green-600">{totalDone}</div>
              </div>
              <div className={`rounded-lg p-3 text-center ${activitiesNotDoneLeft > 0 ? 'bg-destructive/10' : 'bg-muted'}`}>
                <AlertTriangle className={`h-4 w-4 mx-auto mb-1 ${activitiesNotDoneLeft > 0 ? 'text-destructive' : 'text-muted-foreground'}`} />
                <div className="text-xs text-muted-foreground">Pendentes</div>
                <div className={`font-semibold text-lg ${activitiesNotDoneLeft > 0 ? 'text-destructive' : ''}`}>{activitiesNotDoneLeft}</div>
              </div>
            </div>

            {activitiesNotDoneLeft > 0 && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
                <div className="flex items-center gap-2 text-sm text-destructive font-medium">
                  <AlertTriangle className="h-4 w-4" />
                  Atenção: {activitiesNotDoneLeft} atividade(s) não concluída(s)
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Por favor, explique abaixo o que aconteceu com essas atividades.
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Custom Goals vs Achieved */}
      {customGoalsTargets.length > 0 && (
        <div className="space-y-3">
          <Label className="flex items-center gap-2">
            <Target className="h-4 w-4" />
            Metas vs Resultados
          </Label>
          
          {customGoalsTargets.map((goal) => {
            const achieved = parseFloat(customGoalsAchieved[goal.id] || "0");
            return (
              <div key={goal.id} className="grid grid-cols-[1fr,auto,1fr] gap-2 items-center">
                <div className="bg-muted rounded-lg p-2 text-center">
                  <div className="text-xs text-muted-foreground truncate flex items-center justify-center gap-1">
                    Meta {goal.goal_name}
                    {goal.is_pipedrive_linked && (
                      <Badge variant="secondary" className="text-[8px] py-0">PD</Badge>
                    )}
                  </div>
                  <div className="font-semibold text-sm">
                    {goal.daily_target}
                  </div>
                </div>
                {getPerformanceIcon(achieved, goal.daily_target)}
                <div>
                  <Label className="text-xs">Alcançado</Label>
                  <Input
                    type="number"
                    value={customGoalsAchieved[goal.id] || "0"}
                    onChange={(e) => setCustomGoalsAchieved({
                      ...customGoalsAchieved,
                      [goal.id]: e.target.value
                    })}
                    className={`h-9 ${getPerformanceClass(achieved, goal.daily_target)}`}
                    disabled={goal.is_pipedrive_linked}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-primary" />
            Check-out do Dia
          </DialogTitle>
          <DialogDescription>
            {isDeveloper
              ? "Marque as tarefas concluídas e adicione extras se necessário"
              : "Registre os resultados do dia e compare com suas metas"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {isDeveloper ? renderDeveloperCheckout() : renderSalesCheckout()}

          {/* Difference Explanation */}
          {hasGap() && (
            <div className="space-y-2">
              <Label htmlFor="difference" className="text-amber-600 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                {isDeveloper
                  ? "O que aconteceu com as tarefas não concluídas?"
                  : "O que aconteceu? Explique a diferença"}
              </Label>
              <Textarea
                id="difference"
                placeholder={isDeveloper 
                  ? "Explique por que as tarefas não foram concluídas..."
                  : "Explique por que não alcançou a meta ou o que aconteceu com as atividades pendentes..."}
                value={differenceExplanation}
                onChange={(e) => setDifferenceExplanation(e.target.value)}
                rows={3}
              />
            </div>
          )}

          {/* Comments */}
          <div className="space-y-2">
            <Label htmlFor="comments">Comentários gerais</Label>
            <Textarea
              id="comments"
              placeholder="Outros comentários sobre o dia..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button onClick={handleSubmit} disabled={isSubmitting} className="w-full">
            <CheckCircle2 className="h-4 w-4 mr-2" />
            {isSubmitting ? "Salvando..." : "Confirmar Check-out"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
