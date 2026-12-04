import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Sun, Target, ListChecks, MessageSquare, CheckCircle2, Calendar, Activity, AlertCircle, Clock, Building } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { parseJsonField } from "@/lib/parseJsonField";
import { format } from "date-fns";
import { useActivitiesStatus } from "@/hooks/useActivitiesStatus";
import { useAuth } from "@/contexts/AuthContext";

interface DevCheckinTask {
  id: string;
  title: string;
  description: string | null;
  sort_order: number;
}

interface CustomGoal {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  monthly_target: number;
  is_pipedrive_linked?: boolean;
  pipedrive_metric_type?: string | null;
  pipedrive_activity_types?: string[];
}

interface ManagerQuestion {
  id: string;
  question: string;
  required: boolean;
}

interface FunnelStage {
  id: string;
  name: string;
  pipedrive_id: string;
  pipeline_id: string | null;
}

interface Pipeline {
  id: string;
  name: string;
  pipedrive_id: string;
}

interface DailyCheckinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  clientId: string;
  clientName?: string;
  settings: {
    manager_direction?: string;
    manager_question?: string;
    manager_questions?: ManagerQuestion[];
  } | null;
  goals: {
    daily_meetings_scheduled: number;
    daily_activities: number;
    custom_goals?: CustomGoal[];
  } | null;
  priorities: Array<{ id: string; title: string; priority: string }>;
  onComplete: () => void;
  isLoading?: boolean;
}

export function DailyCheckinDialog({
  open,
  onOpenChange,
  userId,
  clientId,
  clientName,
  settings,
  goals,
  priorities,
  onComplete,
  isLoading = false
}: DailyCheckinDialogProps) {
  const { user } = useAuth();
  const [canAchieve, setCanAchieve] = useState<string>("");
  const [observation, setObservation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [funnelStages, setFunnelStages] = useState<FunnelStage[]>([]);
  const [selectedPipelines, setSelectedPipelines] = useState<string[]>([]);
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [previousStages, setPreviousStages] = useState<string[]>([]);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [developerTasks, setDeveloperTasks] = useState<DevCheckinTask[]>([]);
  const [selectedDevTasks, setSelectedDevTasks] = useState<Set<string>>(new Set());
  
  // Multiple question answers
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});

  // Get activities status from Pipedrive
  const { scheduledForDay, overdue, totalToDo, isLoading: activitiesLoading } = useActivitiesStatus(
    clientId,
    user?.email
  );

  // Get manager questions (support both old single question and new array)
  const managerQuestions: ManagerQuestion[] = settings?.manager_questions?.length
    ? settings.manager_questions
    : settings?.manager_question
      ? [{ id: 'legacy', question: settings.manager_question, required: false }]
      : [];

  // Fetch pipelines, stages, and developer info on open
  useEffect(() => {
    if (open && clientId && userId) {
      fetchPipelinesAndStages();
      fetchPreviousStageSelection();
      fetchDeveloperInfo();
    }
  }, [open, clientId, userId]);

  const fetchPipelinesAndStages = async () => {
    // Fetch pipelines
    const { data: pipelinesData } = await supabase
      .from('pipedrive_pipelines')
      .select('id, name, pipedrive_id')
      .eq('client_id', clientId)
      .eq('active_flag', true)
      .order('name');
    
    if (pipelinesData) {
      setPipelines(pipelinesData);
    }

    // Fetch all stages
    const { data: stagesData } = await supabase
      .from('pipedrive_stages')
      .select('id, name, pipedrive_id, pipeline_id')
      .eq('client_id', clientId)
      .eq('active_flag', true)
      .order('stage_order', { ascending: true });
    
    if (stagesData) {
      setFunnelStages(stagesData);
    }
  };

  const fetchDeveloperInfo = async () => {
    const [roleRes, tasksRes] = await Promise.all([
      supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', 'developer')
        .maybeSingle(),
      supabase
        .from('developer_checkin_tasks')
        .select('id, title, description, sort_order')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
    ]);
    setIsDeveloper(!!roleRes.data);
    setDeveloperTasks((tasksRes.data || []) as DevCheckinTask[]);
    setSelectedDevTasks(new Set());
  };

  const fetchPreviousStageSelection = async () => {
    // Get yesterday's log to repeat stage selection
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = format(yesterday, 'yyyy-MM-dd');

    const { data } = await supabase
      .from('daily_checkin_logs')
      .select('selected_funnel_stages')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .eq('log_date', yesterdayStr)
      .maybeSingle();

    if (data?.selected_funnel_stages) {
      const stages = parseJsonField<string>(data.selected_funnel_stages);
      setPreviousStages(stages);
      setSelectedStages(stages);
      
      // Auto-select pipelines based on previous stages
      const pipelineIds = new Set<string>();
      stages.forEach(stageId => {
        const stage = funnelStages.find(s => s.id === stageId);
        if (stage?.pipeline_id) {
          pipelineIds.add(stage.pipeline_id);
        }
      });
      setSelectedPipelines(Array.from(pipelineIds));
    }
  };

  // Update selected pipelines when stages are loaded and previous stages exist
  useEffect(() => {
    if (funnelStages.length > 0 && previousStages.length > 0) {
      const pipelineIds = new Set<string>();
      previousStages.forEach(stageId => {
        const stage = funnelStages.find(s => s.id === stageId);
        if (stage?.pipeline_id) {
          pipelineIds.add(stage.pipeline_id);
        }
      });
      setSelectedPipelines(Array.from(pipelineIds));
    }
  }, [funnelStages, previousStages]);

  const handlePipelineToggle = (pipelineId: string) => {
    setSelectedPipelines(prev => {
      const newPipelines = prev.includes(pipelineId) 
        ? prev.filter(id => id !== pipelineId)
        : [...prev, pipelineId];
      
      // When deselecting a pipeline, also deselect its stages
      if (!newPipelines.includes(pipelineId)) {
        setSelectedStages(currentStages => 
          currentStages.filter(stageId => {
            const stage = funnelStages.find(s => s.id === stageId);
            return stage?.pipeline_id !== pipelineId;
          })
        );
      }
      
      return newPipelines;
    });
  };

  const handleStageToggle = (stageId: string) => {
    setSelectedStages(prev => 
      prev.includes(stageId) 
        ? prev.filter(id => id !== stageId)
        : [...prev, stageId]
    );
  };

  // Filter stages by selected pipelines
  const filteredStages = funnelStages.filter(stage => 
    selectedPipelines.includes(stage.pipeline_id || '')
  );

  const handleSubmit = async () => {
    if (!canAchieve) {
      toast.error("Por favor, indique se acredita que pode atingir a meta");
      return;
    }

    // Check required questions
    for (const q of managerQuestions) {
      if (q.required && !questionAnswers[q.id]?.trim()) {
        toast.error("Por favor, responda todas as perguntas obrigatórias");
        return;
      }
    }

    // For developers, skip sales goal validation
    if (!isDeveloper) {
      // CRITICAL: Validate that goals are not all zero to prevent saving invalid data
      const meetingsTarget = goals?.daily_meetings_scheduled ?? 0;
      const revenueTarget = goals?.daily_activities ?? 0;
      const hasCustomGoals = (goals?.custom_goals || []).some(g => (g.daily_target ?? 0) > 0);

      if (meetingsTarget === 0 && revenueTarget === 0 && !hasCustomGoals) {
        toast.error("Nenhuma meta configurada. Por favor, contate seu gestor para configurar suas metas.");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      
      // Build custom goals targets array
      const customGoalsTargets = (goals?.custom_goals || []).map(g => ({
        id: g.id,
        goal_name: g.goal_name,
        goal_type: g.goal_type,
        daily_target: g.daily_target,
        is_pipedrive_linked: g.is_pipedrive_linked || false,
        pipedrive_metric_type: g.pipedrive_metric_type || null,
        pipedrive_activity_types: g.pipedrive_activity_types || [],
      }));

      // Build question answers array
      const questionsAnswersArray = managerQuestions.map(q => ({
        question_id: q.id,
        question: q.question,
        answer: questionAnswers[q.id] || '',
      }));

      // Build priorities: for developers use selected tasks, for reps use task priorities
      let prioritiesData;
      if (isDeveloper) {
        prioritiesData = developerTasks
          .filter(t => selectedDevTasks.has(t.id))
          .map(t => ({ id: t.id, title: t.title, type: 'dev_task' }));
      } else {
        prioritiesData = priorities.map(p => ({ id: p.id, title: p.title, priority: p.priority }));
      }

      const { error } = await supabase
        .from('daily_checkin_logs')
        .upsert({
          user_id: userId,
          client_id: clientId,
          log_date: today,
          checkin_at: new Date().toISOString(),
          checkin_can_achieve: canAchieve === 'yes',
          checkin_observation: observation || null,
          daily_meetings_target: isDeveloper ? 0 : (goals?.daily_meetings_scheduled || 0),
          daily_revenue_target: isDeveloper ? 0 : (goals?.daily_activities || 0),
          priorities: prioritiesData,
          custom_goals_targets: isDeveloper ? [] : customGoalsTargets,
          selected_funnel_stages: isDeveloper ? [] : selectedStages,
          // Save manager context for historical viewing
          manager_direction: settings?.manager_direction || null,
          manager_question: managerQuestions.length > 0 ? managerQuestions[0].question : null,
          manager_questions_answers: questionsAnswersArray,
          // Activity counts
          activities_scheduled_for_day: isDeveloper ? 0 : scheduledForDay.length,
          activities_overdue: isDeveloper ? 0 : overdue.length,
        } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
          onConflict: 'user_id,client_id,log_date',
        });

      if (error) throw error;

      toast.success("Check-in registrado com sucesso!");
      onComplete();
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving checkin:', error);
      toast.error("Erro ao salvar check-in");
    } finally {
      setIsSubmitting(false);
    }
  };

  const customGoals = goals?.custom_goals || [];

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return "Bom dia";
    if (hour >= 12 && hour < 18) return "Boa tarde";
    return "Boa noite";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-primary" />
            {getGreeting()}! Check-in Diário
          </DialogTitle>
          <DialogDescription className="flex flex-col gap-1">
            <span>{isDeveloper ? 'Revise suas tarefas para hoje' : 'Revise suas metas e prioridades para hoje'}</span>
            {clientName && (
              <Badge variant="outline" className="w-fit mt-1 bg-primary/10 border-primary/30">
                <Building className="h-3 w-3 mr-1" />
                {clientName}
              </Badge>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {isDeveloper ? (
            /* Developer: Task-based check-in */
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <ListChecks className="h-4 w-4" />
                Tarefas do Dia
              </Label>
              {developerTasks.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-3 border border-dashed rounded-lg">
                  Nenhuma tarefa configurada. Contate seu gestor.
                </div>
              ) : (
                <div className="space-y-1">
                  {developerTasks.map((task) => (
                    <div key={task.id} className="flex items-start gap-2 p-2 border rounded-lg bg-muted/30">
                      <Checkbox
                        id={`devtask-${task.id}`}
                        checked={selectedDevTasks.has(task.id)}
                        onCheckedChange={() => {
                          setSelectedDevTasks(prev => {
                            const next = new Set(prev);
                            if (next.has(task.id)) next.delete(task.id);
                            else next.add(task.id);
                            return next;
                          });
                        }}
                        className="mt-0.5"
                      />
                      <div className="flex-1">
                        <Label htmlFor={`devtask-${task.id}`} className="text-sm cursor-pointer font-medium">
                          {task.title}
                        </Label>
                        {task.description && (
                          <p className="text-xs text-muted-foreground mt-0.5">{task.description}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Activities Panel */}
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Atividades do Pipedrive
                </Label>
                {activitiesLoading ? (
                  <div className="text-sm text-muted-foreground">Carregando...</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-muted rounded-lg p-3 text-center">
                      <Calendar className="h-4 w-4 mx-auto mb-1 text-primary" />
                      <div className="text-xs text-muted-foreground">Para Hoje</div>
                      <div className="font-semibold text-lg">{scheduledForDay.length}</div>
                    </div>
                    <div className={`rounded-lg p-3 text-center ${overdue.length > 0 ? 'bg-destructive/10 border border-destructive/20' : 'bg-muted'}`}>
                      <AlertCircle className={`h-4 w-4 mx-auto mb-1 ${overdue.length > 0 ? 'text-destructive' : 'text-muted-foreground'}`} />
                      <div className="text-xs text-muted-foreground">Atrasadas</div>
                      <div className={`font-semibold text-lg ${overdue.length > 0 ? 'text-destructive' : ''}`}>{overdue.length}</div>
                    </div>
                  </div>
                )}
                {totalToDo > 0 && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Total de atividades para fazer hoje: {totalToDo}
                  </p>
                )}
              </div>

              {/* Daily Goals - Custom metrics only */}
              {customGoals.length > 0 && (
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Target className="h-4 w-4" />
                    Metas do Dia
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    {customGoals.map((goal) => (
                      <div key={goal.id} className="bg-muted rounded-lg p-3 text-center">
                        <div className="text-xs text-muted-foreground truncate">{goal.goal_name}</div>
                        <div className="font-semibold text-sm">
                          {goal.daily_target || 0}
                        </div>
                        {goal.is_pipedrive_linked && (
                          <Badge variant="secondary" className="text-[10px] mt-1">Pipedrive</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Funnel Selection */}
              <div className="space-y-3">
                <Label className="flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Funis e Etapas que vai trabalhar hoje
                </Label>
                <div className="space-y-2">
                  <span className="text-xs text-muted-foreground font-medium">1. Selecione os funis:</span>
                  <div className="grid grid-cols-2 gap-2">
                    {pipelines.map((pipeline) => (
                      <div key={pipeline.id} className="flex items-center space-x-2">
                        <Checkbox
                          id={`pipeline-${pipeline.id}`}
                          checked={selectedPipelines.includes(pipeline.pipedrive_id)}
                          onCheckedChange={() => handlePipelineToggle(pipeline.pipedrive_id)}
                        />
                        <Label htmlFor={`pipeline-${pipeline.id}`} className="text-sm cursor-pointer truncate">
                          {pipeline.name}
                        </Label>
                      </div>
                    ))}
                  </div>
                </div>
                {selectedPipelines.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs text-muted-foreground font-medium">2. Selecione as etapas:</span>
                    {previousStages.length > 0 && (
                      <p className="text-xs text-muted-foreground">Baseado no dia anterior</p>
                    )}
                    <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto border rounded-md p-2 bg-muted/30">
                      {filteredStages.map((stage) => {
                        const pipeline = pipelines.find(p => p.pipedrive_id === stage.pipeline_id);
                        return (
                          <div key={stage.id} className="flex items-center space-x-2">
                            <Checkbox
                              id={stage.id}
                              checked={selectedStages.includes(stage.id)}
                              onCheckedChange={() => handleStageToggle(stage.id)}
                            />
                            <Label htmlFor={stage.id} className="text-sm cursor-pointer truncate" title={`${pipeline?.name}: ${stage.name}`}>
                              {stage.name}
                            </Label>
                          </div>
                        );
                      })}
                    </div>
                    {filteredStages.length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-2">
                        Nenhuma etapa encontrada para os funis selecionados
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Priorities - only for non-developers */}
          {!isDeveloper && priorities.length > 0 && (
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <ListChecks className="h-4 w-4" />
                Prioridades
              </Label>
              <div className="space-y-1 max-h-32 overflow-y-auto">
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

          {/* Manager Direction */}
          {settings?.manager_direction && (
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Direcionamento do Gestor
              </Label>
              <div className="bg-primary/10 border border-primary/20 rounded-lg p-3 text-sm">
                {settings.manager_direction}
              </div>
            </div>
          )}

          {/* Manager Questions with individual answers */}
          {managerQuestions.length > 0 && (
            <div className="space-y-3">
              <Label className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Perguntas do Gestor
              </Label>
              {managerQuestions.map((q, index) => (
                <div key={q.id} className="space-y-2 bg-accent/30 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <Badge variant="outline" className="text-xs flex-shrink-0">{index + 1}</Badge>
                    <div className="flex-1">
                      <p className="text-sm font-medium">
                        {q.question}
                        {q.required && <span className="text-destructive ml-1">*</span>}
                      </p>
                      <Textarea
                        className="mt-2"
                        placeholder="Sua resposta..."
                        value={questionAnswers[q.id] || ''}
                        onChange={(e) => setQuestionAnswers(prev => ({
                          ...prev,
                          [q.id]: e.target.value
                        }))}
                        rows={2}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Can Achieve */}
          <div className="space-y-2">
            <Label>{isDeveloper ? 'Acredita que consegue completar as tarefas de hoje?' : 'Acredita que consegue atingir a meta de hoje?'}</Label>
            <RadioGroup value={canAchieve} onValueChange={setCanAchieve} className="flex gap-4">
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="yes" id="yes" />
                <Label htmlFor="yes" className="cursor-pointer">Sim</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="no" id="no" />
                <Label htmlFor="no" className="cursor-pointer">Não</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="maybe" id="maybe" />
                <Label htmlFor="maybe" className="cursor-pointer">Talvez</Label>
              </div>
            </RadioGroup>
          </div>

          {/* Observation */}
          <div className="space-y-2">
            <Label htmlFor="observation">Observações</Label>
            <Textarea
              id="observation"
              placeholder="Alguma observação ou comentário sobre o dia?"
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button onClick={handleSubmit} disabled={isSubmitting || isLoading} className="w-full">
            <CheckCircle2 className="h-4 w-4 mr-2" />
            {isLoading ? "Carregando metas..." : isSubmitting ? "Salvando..." : "Confirmar Check-in"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
