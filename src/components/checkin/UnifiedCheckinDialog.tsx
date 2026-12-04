import { useState, useEffect } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ProspectBreakdownBadge } from "@/components/meetings/ProspectBreakdownBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Sun, Target, ListChecks, MessageSquare, CheckCircle2, Calendar, Users, Activity, Building2, Loader2, ArrowLeft, ArrowRight, GripVertical, Plus, X, CornerDownRight, ChevronDown, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { ForecastDatePicker } from "./ForecastDatePicker";
import { STD_ATIVIDADES, resolveStdTarget, subGoalIds } from '@/lib/checkinStdGoals';
import { parseJsonField } from "@/lib/parseJsonField";
import {
  type DevSubtask,
  applyForecastChange,
  makeSubtask,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
  previousForecast,
  shortForecast,
} from "@/lib/devSubtasks";

/** Previsão de uma tarefa no check-in: data atual + rastro das anteriores. */
interface ForecastState {
  date: string | null;
  history: string[];
}
import {
  type DevMetricDay,
  devMetricLabel,
  loadDevMetricsForDay,
  saveDevMetricTargets,
} from "@/lib/devMetricSources";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { notifyCheckinCompleted } from "@/lib/notaFiscalUpload";
import { parseCheckinJsonRecords } from "./checkinJson";

interface DevCheckinTask {
  id: string;
  title: string;
  description: string | null;
  sort_order: number;
  start_time?: string | null;
  end_time?: string | null;
}

// Normalize a DB/JSON time value to the 'HH:MM' shown in the UI.
const fmtTime = (v?: string | null) => (v ? String(v).slice(0, 5) : "");

interface CustomGoal {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  monthly_target: number;
  parent_goal_id?: string | null;
  parent_std_metric?: string | null;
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

interface ClientCheckinData {
  clientId: string;
  clientName: string;
  isDeveloper: boolean;
  developerTasks: DevCheckinTask[];
  settings: {
    checkin_time: string;
    checkout_time: string;
    timezone: string;
    manager_direction?: string;
    manager_question?: string;
    use_auto_calculated_meetings?: boolean;
    use_auto_calculated_revenue?: boolean;
    use_auto_calculated_orders?: boolean;
    override_daily_meetings?: number;
    override_daily_revenue?: number;
    override_daily_orders?: number;
  } | null;
  customGoals: CustomGoal[];
  pipelines: Pipeline[];
  funnelStages: FunnelStage[];
  selectedPipelines: string[];
  selectedStages: string[];
  previousStages: string[];
  calculatedGoals: {
    daily_meetings_target: number;
    daily_revenue_target: number;
    daily_orders_target?: number;
  } | null;
}

interface Priority {
  id: string;
  title: string;
  priority: string;
  client_id: string;
  client_name?: string;
}

interface PersistedDevTask {
  id: string;
  title: string;
  status?: unknown;
  subtasks?: unknown;
  forecast_date?: unknown;
  forecast_history?: unknown;
}

function isPersistedDevTask(value: Record<string, unknown>): value is Record<string, unknown> & PersistedDevTask {
  return typeof value.id === "string" && typeof value.title === "string";
}

interface UnifiedCheckinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userClients: Array<{ id: string; name: string }>;
  onComplete: () => void;
}

function SortableDevTaskItem({
  task,
  clientId,
  checked,
  onToggle,
  subtasks,
  draft,
  onDraftChange,
  onAddSubtask,
  onRemoveSubtask,
  onTitleChange,
  onSubtaskTitleChange,
  forecast,
  onForecastChange,
  expanded,
  onToggleExpanded,
}: {
  task: DevCheckinTask;
  clientId: string;
  checked: boolean;
  onToggle: () => void;
  subtasks: DevSubtask[];
  draft: string;
  onDraftChange: (value: string) => void;
  onAddSubtask: () => void;
  onRemoveSubtask: (subtaskId: string) => void;
  onTitleChange: (title: string) => void;
  onSubtaskTitleChange: (subtaskId: string, title: string) => void;
  forecast: ForecastState;
  onForecastChange: (value: string) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <div ref={setNodeRef} style={style} className="p-2 border rounded-lg bg-muted/30">
      <div className="flex items-start gap-2">
        <button {...attributes} {...listeners} className="cursor-grab touch-none mt-0.5">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </button>
        <Checkbox
          id={`devtask-${clientId}-${task.id}`}
          checked={checked}
          onCheckedChange={onToggle}
          className="mt-0.5"
        />
        {(task.start_time || task.end_time) && (
          <span className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
            {fmtTime(task.start_time) || "--:--"}–{fmtTime(task.end_time) || "--:--"}
          </span>
        )}
        <div className="flex-1">
          {/* Editável no popup: o nome da tarefa muda com o dia, e obrigar a ir
              em Configurações para ajustar um título trava o check-in. */}
          {checked ? (
            <Input
              value={task.title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Nome da tarefa"
              className="h-7 bg-background text-sm font-medium"
            />
          ) : (
            <Label htmlFor={`devtask-${clientId}-${task.id}`} className="text-sm cursor-pointer font-medium">
              {task.title}
            </Label>
          )}
          {task.description && (
            <p className="text-xs text-muted-foreground mt-0.5">{task.description}</p>
          )}
        </div>
        {checked && (
          <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
            {/* Resumo fechado: o essencial sem abrir nada. */}
            {subtasks.length > 0 && (
              <Badge variant="secondary" className="text-[10px]">
                {subtasks.length} subtarefa{subtasks.length > 1 ? "s" : ""}
              </Badge>
            )}
            {forecast.date && (
              <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-700">
                até {shortForecast(forecast.date)}
              </Badge>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={onToggleExpanded}
              title={expanded ? "Fechar detalhes" : "Abrir detalhes"}
            >
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </Button>
          </div>
        )}
      </div>

      {/* Detalhe da tarefa — fechado por padrão para a lista não virar um muro
          de campos. Aqui o dev diz o que entrega HOJE dentro do tema e até
          quando pretende fechá-lo. */}
      {checked && expanded && (
        <div className="mt-2 ml-6 space-y-1 border-l-2 border-border pl-3">
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            <Label className="text-[11px] text-muted-foreground">Previsão de conclusão</Label>
            <ForecastDatePicker value={forecast.date} onChange={onForecastChange} />
            {previousForecast(forecast.history) && (
              <span
                className="rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
                title={`Previsões anteriores: ${forecast.history.map(shortForecast).join(" → ")}`}
              >
                editada · antes {shortForecast(previousForecast(forecast.history))}
              </span>
            )}
          </div>

          {subtasks.map((sub) => (
            <div key={sub.id} className="flex items-center gap-2 group">
              <CornerDownRight className="h-3 w-3 shrink-0 text-muted-foreground" />
              <Input
                value={sub.title}
                onChange={(e) => onSubtaskTitleChange(sub.id, e.target.value)}
                className="h-6 flex-1 bg-background px-1.5 text-xs"
              />
              {sub.carried_over && (
                <Badge variant="outline" className="shrink-0 text-[9px] text-amber-600 border-amber-600/40">
                  de ontem
                </Badge>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-5 w-5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
                onClick={() => onRemoveSubtask(sub.id)}
                title="Remover subtarefa"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <div className="flex gap-1 pt-0.5">
            <Input
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAddSubtask();
                }
              }}
              placeholder={subtasks.length === 0 ? "O que você vai fazer hoje nessa tarefa?" : "Adicionar outra..."}
              className="h-7 text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7 shrink-0"
              onClick={onAddSubtask}
              disabled={!draft.trim()}
              title="Adicionar subtarefa"
            >
              <Plus className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function UnifiedCheckinDialog({
  open,
  onOpenChange,
  userId,
  userClients,
  onComplete
}: UnifiedCheckinDialogProps) {
  const [canAchieve, setCanAchieve] = useState<string>("");
  const [observation, setObservation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [clientsData, setClientsData] = useState<Map<string, ClientCheckinData>>(new Map());
  const [priorities, setPriorities] = useState<Priority[]>([]);
  const [selectedDevTasks, setSelectedDevTasks] = useState<Map<string, Set<string>>>(new Map());
  const [orderedDevTasks, setOrderedDevTasks] = useState<Map<string, DevCheckinTask[]>>(new Map());
  // Subtarefas do dia por tarefa, chaveadas por `${clientId}:${taskId}`.
  // Métricas do time que o dev acompanha — carregadas uma vez, não por conta.
  // De manhã só definimos a META; o realizado é calculado no check-out.
  const [devMetrics, setDevMetrics] = useState<DevMetricDay[]>([]);
  const [devSubtasks, setDevSubtasks] = useState<Map<string, DevSubtask[]>>(new Map());
  const [subtaskDrafts, setSubtaskDrafts] = useState<Map<string, string>>(new Map());
  // Previsão por tarefa, herdada do último dia e editável aqui. Persistir no
  // check-in é o que faz a data sobreviver entre um dia e outro.
  const [devForecasts, setDevForecasts] = useState<Map<string, ForecastState>>(new Map());
  // Tarefas com o detalhe aberto. Fechadas por padrão: a lista existe para
  // escolher o dia, não para editar tudo de uma vez.
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());

  const subtaskKey = (clientId: string, taskId: string) => `${clientId}:${taskId}`;

  const dndSensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  
  // Wizard state
  const [currentStep, setCurrentStep] = useState(0);
  const totalSteps = userClients.length + 1; // +1 for final confirmation step

  // Reset wizard when dialog opens/closes
  useEffect(() => {
    if (open) {
      setCurrentStep(0);
      setCanAchieve("");
      setObservation("");
    }
  }, [open]);

  // Fetch all client data when dialog opens
  useEffect(() => {
    if (open && userId && userClients.length > 0) {
      fetchAllClientsData();
    }
  }, [open, userId, userClients]);

  const fetchAllClientsData = async () => {
    setIsLoading(true);
    const newClientsData = new Map<string, ClientCheckinData>();

    // Métricas em try próprio e antes do resto: elas são da pessoa, não das
    // contas, e não podem sumir porque a carga de uma conta falhou. Aqui só
    // exibimos a meta do dia — quem preenche o realizado é o check-out.
    try {
      setDevMetrics(await loadDevMetricsForDay(userId, format(new Date(), 'yyyy-MM-dd'), false));
    } catch (metricsError) {
      console.error('Erro ao carregar métricas do developer:', metricsError);
      setDevMetrics([]);
    }

    try {
      // Fetch all priorities across all clients
      const { data: tasksData } = await supabase
        .from('tasks')
        .select('id, title, priority, client_id')
        .eq('assigned_to', userId)
        .eq('status', 'pending')
        .order('priority', { ascending: true })
        .limit(20);

      if (tasksData) {
        const prioritiesWithClientNames = tasksData.map(task => {
          const client = userClients.find(c => c.id === task.client_id);
          return {
            ...task,
            client_name: client?.name
          };
        });
        setPriorities(prioritiesWithClientNames);
      }

      // Fetch data for each client
      for (const client of userClients) {
        const clientData = await fetchClientData(client.id, client.name);
        newClientsData.set(client.id, clientData);
      }

      // Initialize ordered dev tasks
      const newOrderedTasks = new Map<string, DevCheckinTask[]>();
      for (const [cId, data] of newClientsData) {
        if (data.isDeveloper && data.developerTasks.length > 0) {
          newOrderedTasks.set(cId, [...data.developerTasks]);
        }
      }
      setOrderedDevTasks(newOrderedTasks);

      setClientsData(newClientsData);
    } catch (error) {
      console.error('Error fetching client data:', error);
      toast.error("Erro ao carregar dados dos clientes");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchClientData = async (clientId: string, clientName: string): Promise<ClientCheckinData> => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');

    // Fetch all data in parallel (including role check and dev tasks)
    const [settingsRes, customGoalsRes, pipelinesRes, stagesRes, previousLogRes, allocationsRes, roleRes, devTasksRes] = await Promise.all([
      supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .maybeSingle(),
      supabase
        .from('daily_checkin_goals')
        .select('*')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true }),
      supabase
        .from('pipedrive_pipelines')
        .select('id, name, pipedrive_id')
        .eq('client_id', clientId)
        .eq('active_flag', true)
        .order('name'),
      supabase
        .from('pipedrive_stages')
        .select('id, name, pipedrive_id, pipeline_id')
        .eq('client_id', clientId)
        .eq('active_flag', true)
        .order('stage_order', { ascending: true }),
      // Último log ANTERIOR a hoje, não "ontem" no calendário: numa segunda,
      // ontem é domingo e a tarefa que ficou aberta na sexta se perderia.
      supabase
        .from('daily_checkin_logs')
        .select('selected_funnel_stages, checkout_custom_goals_achieved, priorities, log_date')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .lt('log_date', todayStr)
        .order('log_date', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('user_goal_allocations')
        .select('meetings_allocation, revenue_allocation')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .maybeSingle(),
      supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', 'developer')
        .maybeSingle(),
      supabase
        .from('developer_checkin_tasks')
        .select('id, title, description, sort_order, start_time, end_time')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
    ]);

    const isDeveloper = !!roleRes.data;
    const developerTasks = (devTasksRes.data || []) as DevCheckinTask[];

    // Continuidade: uma tarefa fica no dia seguinte ATÉ ser marcada como feita,
    // levando junto o recorte do dia e a previsão. É o oposto do que existia
    // antes (que retomava justamente as CONCLUÍDAS): o tema aberto é o que
    // precisa reaparecer, o fechado não.
    if (isDeveloper && developerTasks.length > 0) {
      const templateIds = new Set(developerTasks.map(dt => dt.id));
      const prevTasks = parseCheckinJsonRecords(previousLogRes.data?.checkout_custom_goals_achieved)
        .filter(isPersistedDevTask);
      // Sem check-out no último dia, o planejado do check-in vale como aberto.
      const prevSource = prevTasks.length > 0
        ? prevTasks
        : parseCheckinJsonRecords(previousLogRes.data?.priorities).filter(isPersistedDevTask);

      const preSelected = new Set<string>();
      const carriedSubtasks = new Map<string, DevSubtask[]>();
      const carriedForecasts = new Map<string, ForecastState>();

      for (const t of prevSource) {
        if (!t?.id || !templateIds.has(String(t.id))) continue;
        if (parseTaskStatus(t.status) === 'done') continue; // fechada: não volta

        const id = String(t.id);
        preSelected.add(id);

        const undone = parseSubtasks(t.subtasks)
          .filter(s => !s.done)
          .map(s => ({ ...s, done: false, carried_over: true }));
        if (undone.length > 0) carriedSubtasks.set(id, undone);

        if (t.forecast_date) {
          carriedForecasts.set(id, {
            date: String(t.forecast_date),
            history: parseForecastHistory(t.forecast_history),
          });
        }
      }

      if (carriedSubtasks.size > 0) {
        setDevSubtasks(prev => {
          const newMap = new Map(prev);
          for (const [taskId, subs] of carriedSubtasks) {
            newMap.set(subtaskKey(clientId, taskId), subs);
          }
          return newMap;
        });
      }

      if (carriedForecasts.size > 0) {
        setDevForecasts(prev => {
          const newMap = new Map(prev);
          for (const [taskId, f] of carriedForecasts) {
            newMap.set(subtaskKey(clientId, taskId), f);
          }
          return newMap;
        });
      }

      if (preSelected.size > 0) {
        setSelectedDevTasks(prev => {
          const newMap = new Map(prev);
          newMap.set(clientId, preSelected);
          return newMap;
        });
      }
    }

    const settingsRow = settingsRes.data;
    const settings: NonNullable<ClientCheckinData["settings"]> = settingsRow ? {
      checkin_time: settingsRow.checkin_time,
      checkout_time: settingsRow.checkout_time,
      timezone: settingsRow.timezone,
      manager_direction: settingsRow.manager_direction ?? undefined,
      manager_question: settingsRow.manager_question ?? undefined,
      use_auto_calculated_meetings: Boolean(settingsRow.use_auto_calculated_meetings ?? true),
      use_auto_calculated_revenue: Boolean(settingsRow.use_auto_calculated_revenue ?? true),
      use_auto_calculated_orders: Boolean(settingsRow.use_auto_calculated_orders ?? true),
      override_daily_meetings: settingsRow.override_daily_meetings == null ? undefined : Number(settingsRow.override_daily_meetings),
      override_daily_revenue: settingsRow.override_daily_revenue == null ? undefined : Number(settingsRow.override_daily_revenue),
      override_daily_orders: settingsRow.override_daily_orders == null ? undefined : Number(settingsRow.override_daily_orders),
    } : {
      checkin_time: '06:30:00',
      checkout_time: '12:45:00',
      timezone: 'America/Sao_Paulo'
    };

    const previousStages = parseJsonField<string>(previousLogRes.data?.selected_funnel_stages);
    
    const pipelines = pipelinesRes.data || [];
    const funnelStages = stagesRes.data || [];
    const pipelineIds = new Set<string>();
    previousStages.forEach(stageId => {
      const stage = funnelStages.find(s => s.id === stageId);
      if (stage?.pipeline_id) {
        pipelineIds.add(stage.pipeline_id);
      }
    });

    const allocations = allocationsRes.data;
    const calculatedGoals = allocations ? {
      daily_meetings_target: Math.ceil((allocations.meetings_allocation || 0) / 22),
      daily_revenue_target: Math.ceil((allocations.revenue_allocation || 0) / 22)
    } : null;

    return {
      clientId,
      clientName,
      isDeveloper,
      developerTasks,
      settings,
      customGoals: (customGoalsRes.data || []) as unknown as CustomGoal[],
      pipelines,
      funnelStages,
      selectedPipelines: Array.from(pipelineIds),
      selectedStages: previousStages,
      previousStages,
      calculatedGoals
    };
  };

  const getGoalsForClient = (clientData: ClientCheckinData) => {
    const settings = clientData.settings;
    if (!settings) return { daily_meetings_scheduled: 0, daily_activities: 0 };

    // Helper: use auto-calculated if enabled AND has value, otherwise fallback to override
    const getMeetings = () => {
      if (settings.use_auto_calculated_meetings && clientData.calculatedGoals?.daily_meetings_target) {
        return clientData.calculatedGoals.daily_meetings_target;
      }
      return settings.override_daily_meetings || 0;
    };

    const getRevenue = () => {
      if (settings.use_auto_calculated_revenue && clientData.calculatedGoals?.daily_revenue_target) {
        return Math.round(clientData.calculatedGoals.daily_revenue_target);
      }
      return Math.round(settings.override_daily_revenue || 0);
    };

    // Leads Validados (orders): override do gestor (não há auto-cálculo).
    const getOrders = () => {
      if (settings.use_auto_calculated_orders && clientData.calculatedGoals?.daily_orders_target) {
        return Math.round(clientData.calculatedGoals.daily_orders_target);
      }
      return Math.round(settings.override_daily_orders || 0);
    };

    return {
      daily_meetings_scheduled: getMeetings(),
      daily_activities: getRevenue(),
      daily_orders: getOrders()
    };
  };

  const handlePipelineToggle = (clientId: string, pipelineId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;

      const newPipelines = clientData.selectedPipelines.includes(pipelineId)
        ? clientData.selectedPipelines.filter(id => id !== pipelineId)
        : [...clientData.selectedPipelines, pipelineId];

      // When deselecting a pipeline, also deselect its stages
      let newStages = clientData.selectedStages;
      if (!newPipelines.includes(pipelineId)) {
        newStages = clientData.selectedStages.filter(stageId => {
          const stage = clientData.funnelStages.find(s => s.id === stageId);
          return stage?.pipeline_id !== pipelineId;
        });
      }

      newMap.set(clientId, {
        ...clientData,
        selectedPipelines: newPipelines,
        selectedStages: newStages
      });
      return newMap;
    });
  };

  const handleStageToggle = (clientId: string, stageId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;

      const newStages = clientData.selectedStages.includes(stageId)
        ? clientData.selectedStages.filter(id => id !== stageId)
        : [...clientData.selectedStages, stageId];

      newMap.set(clientId, {
        ...clientData,
        selectedStages: newStages
      });
      return newMap;
    });
  };

  const handleNext = () => {
    if (currentStep < totalSteps - 1) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = async () => {
    if (!canAchieve) {
      toast.error("Por favor, indique se acredita que pode atingir as metas");
      return;
    }

    setIsSubmitting(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const checkinAt = new Date().toISOString();

      // Submit checkin for each client
      for (const [clientId, clientData] of clientsData) {
        const goals = getGoalsForClient(clientData);
        
        // Build priorities: for developers use selected tasks, for reps use task priorities
        let prioritiesData;
        if (clientData.isDeveloper) {
          const clientTaskIds = selectedDevTasks.get(clientId) || new Set<string>();
          const ordered = orderedDevTasks.get(clientId) || clientData.developerTasks;
          prioritiesData = ordered
            .filter(t => clientTaskIds.has(t.id))
            .map(t => ({
              id: t.id,
              title: t.title,
              type: 'dev_task',
              start_time: fmtTime(t.start_time) || null,
              end_time: fmtTime(t.end_time) || null,
              // Recorte do dia dentro do tema — ver src/lib/devSubtasks.ts.
              subtasks: (devSubtasks.get(subtaskKey(clientId, t.id)) || []).map(s => ({
                id: s.id,
                title: s.title,
                done: false,
                ...(s.carried_over ? { carried_over: true } : {}),
              })),
              // A previsão vive no check-in também: é o que a faz sobreviver de
              // um dia para o outro sem depender de ter havido check-out.
              forecast_date: getForecast(clientId, t.id).date,
              forecast_history: getForecast(clientId, t.id).history,
            }));
        } else {
          prioritiesData = priorities.filter(p => p.client_id === clientId).map(p => ({ 
            id: p.id, 
            title: p.title, 
            priority: p.priority 
          }));
        }

        // A tela ja mostrava a meta de Atividades como a soma das submetas
        // (stdValue), mas gravava o valor cru da configuracao. Era dai que vinha
        // a divergencia com a Reuniao Diaria, que sempre somou.
        const subAtividades = subGoalIds(clientData.customGoals, STD_ATIVIDADES);
        const metaAtividades = resolveStdTarget(
          subAtividades,
          clientData.customGoals,
          goals.daily_activities,
        );

        const customGoalsTargets = clientData.customGoals.map(g => ({
          id: g.id,
          goal_name: g.goal_name,
          goal_type: g.goal_type,
          daily_target: g.daily_target,
          parent_goal_id: g.parent_goal_id ?? null,
          parent_std_metric: g.parent_std_metric ?? null
        }));

        const { error } = await supabase
          .from('daily_checkin_logs')
          .upsert({
            user_id: userId,
            client_id: clientId,
            log_date: today,
            checkin_at: checkinAt,
            checkin_can_achieve: canAchieve === 'yes',
            checkin_observation: observation || null,
            daily_meetings_target: clientData.isDeveloper ? 0 : goals.daily_meetings_scheduled,
            daily_orders_target: clientData.isDeveloper ? 0 : goals.daily_orders,
            daily_revenue_target: clientData.isDeveloper ? 0 : metaAtividades,
            priorities: prioritiesData,
            // As métricas do dev NÃO moram aqui: elas são da pessoa e somam
            // todas as contas, então vivem em developer_metrics / _entries.
            custom_goals_targets: clientData.isDeveloper ? [] : customGoalsTargets,
            selected_funnel_stages: clientData.isDeveloper ? [] : clientData.selectedStages,
            manager_direction: clientData.settings?.manager_direction || null,
            manager_question: clientData.settings?.manager_question || null
          } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
            onConflict: 'user_id,client_id,log_date',
          });

        if (error) throw error;
      }

      // Metas do dia das métricas do time. Falhar aqui não invalida o check-in
      // das tarefas, mas o dev precisa saber que a meta não foi gravada.
      if (devMetrics.length > 0) {
        try {
          await saveDevMetricTargets(
            userId,
            today,
            devMetrics.map(m => ({ metricId: m.id, target: m.target })),
          );
        } catch (metricsError) {
          console.error('Erro ao salvar metas das métricas:', metricsError);
          toast.error("Check-in salvo, mas não foi possível gravar a meta das métricas.");
        }
      }

      toast.success("Check-in registrado com sucesso para todos os clientes!");
      onComplete();
      // Avisa quem não é o pai deste diálogo — ver notifyCheckinCompleted.
      notifyCheckinCompleted();
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving checkin:', error);
      toast.error("Erro ao salvar check-in");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDevTaskToggle = (clientId: string, taskId: string) => {
    setSelectedDevTasks(prev => {
      const newMap = new Map(prev);
      const clientSet = new Set(newMap.get(clientId) || []);
      if (clientSet.has(taskId)) {
        clientSet.delete(taskId);
      } else {
        clientSet.add(taskId);
      }
      newMap.set(clientId, clientSet);
      return newMap;
    });
  };

  const setSubtaskDraft = (clientId: string, taskId: string, value: string) => {
    setSubtaskDrafts(prev => {
      const newMap = new Map(prev);
      newMap.set(subtaskKey(clientId, taskId), value);
      return newMap;
    });
  };

  const addDevSubtask = (clientId: string, taskId: string) => {
    const key = subtaskKey(clientId, taskId);
    const title = (subtaskDrafts.get(key) || "").trim();
    if (!title) return;
    setDevSubtasks(prev => {
      const newMap = new Map(prev);
      newMap.set(key, [...(newMap.get(key) || []), makeSubtask(title)]);
      return newMap;
    });
    setSubtaskDraft(clientId, taskId, "");
  };

  // Renomear a tarefa no popup vale só para o dia: mexe na cópia ordenada que
  // vai para o log, não no modelo reutilizável (developer_checkin_tasks).
  const renameDevTask = (clientId: string, taskId: string, title: string) => {
    setOrderedDevTasks(prev => {
      const newMap = new Map(prev);
      const list = newMap.get(clientId) || clientsData.get(clientId)?.developerTasks || [];
      newMap.set(clientId, list.map(t => (t.id === taskId ? { ...t, title } : t)));
      return newMap;
    });
  };

  const renameDevSubtask = (clientId: string, taskId: string, subtaskId: string, title: string) => {
    const key = subtaskKey(clientId, taskId);
    setDevSubtasks(prev => {
      const newMap = new Map(prev);
      newMap.set(key, (newMap.get(key) || []).map(s => (s.id === subtaskId ? { ...s, title } : s)));
      return newMap;
    });
  };

  const getForecast = (clientId: string, taskId: string): ForecastState =>
    devForecasts.get(subtaskKey(clientId, taskId)) ?? { date: null, history: [] };

  const setDevForecast = (clientId: string, taskId: string, value: string) => {
    const key = subtaskKey(clientId, taskId);
    setDevForecasts(prev => {
      const newMap = new Map(prev);
      const cur = newMap.get(key) ?? { date: null, history: [] };
      const next = applyForecastChange(cur.date, cur.history, value || null);
      newMap.set(key, { date: next.forecast_date, history: next.forecast_history });
      return newMap;
    });
  };

  const toggleTaskExpanded = (clientId: string, taskId: string) => {
    const key = subtaskKey(clientId, taskId);
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const removeDevSubtask = (clientId: string, taskId: string, subtaskId: string) => {
    const key = subtaskKey(clientId, taskId);
    setDevSubtasks(prev => {
      const newMap = new Map(prev);
      newMap.set(key, (newMap.get(key) || []).filter(s => s.id !== subtaskId));
      return newMap;
    });
  };

  const handleDevTaskDragEnd = (clientId: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setOrderedDevTasks(prev => {
      const newMap = new Map(prev);
      const tasks = newMap.get(clientId) || [];
      const oldIndex = tasks.findIndex(t => t.id === active.id);
      const newIndex = tasks.findIndex(t => t.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      newMap.set(clientId, arrayMove(tasks, oldIndex, newIndex));
      return newMap;
    });
  };

  const getOrderedTasks = (clientData: ClientCheckinData): DevCheckinTask[] => {
    return orderedDevTasks.get(clientData.clientId) || clientData.developerTasks;
  };

  const renderClientSection = (clientData: ClientCheckinData) => {
    const goals = getGoalsForClient(clientData);
    const filteredStages = clientData.funnelStages.filter(stage => 
      clientData.selectedPipelines.includes(stage.pipeline_id || '')
    );
    const clientSelectedTasks = selectedDevTasks.get(clientData.clientId) || new Set<string>();
    const tasks = getOrderedTasks(clientData);

    return (
      <div className="space-y-4">
        {clientData.isDeveloper ? (
          /* Developer: Task-based check-in */
          <div className="space-y-2">
            <div className="space-y-0.5">
              <Label className="flex items-center gap-2 text-sm">
                <ListChecks className="h-4 w-4" />
                Tarefas do Dia
              </Label>
              <p className="text-xs text-muted-foreground">
                Selecione as tarefas de hoje e quebre cada uma no que você pretende
                entregar hoje dentro dela.
              </p>
            </div>
            {tasks.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-3 border border-dashed rounded-lg">
                Nenhuma tarefa configurada para este cliente
              </div>
            ) : (
              <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={(e) => handleDevTaskDragEnd(clientData.clientId, e)}>
                <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1">
                    {tasks.map((task) => (
                      <SortableDevTaskItem
                        key={task.id}
                        task={task}
                        clientId={clientData.clientId}
                        checked={clientSelectedTasks.has(task.id)}
                        onToggle={() => handleDevTaskToggle(clientData.clientId, task.id)}
                        subtasks={devSubtasks.get(subtaskKey(clientData.clientId, task.id)) || []}
                        draft={subtaskDrafts.get(subtaskKey(clientData.clientId, task.id)) || ""}
                        onDraftChange={(v) => setSubtaskDraft(clientData.clientId, task.id, v)}
                        onAddSubtask={() => addDevSubtask(clientData.clientId, task.id)}
                        onRemoveSubtask={(sid) => removeDevSubtask(clientData.clientId, task.id, sid)}
                        onTitleChange={(title) => renameDevTask(clientData.clientId, task.id, title)}
                        onSubtaskTitleChange={(sid, title) =>
                          renameDevSubtask(clientData.clientId, task.id, sid, title)
                        }
                        forecast={getForecast(clientData.clientId, task.id)}
                        onForecastChange={(v) => setDevForecast(clientData.clientId, task.id, v)}
                        expanded={expandedTasks.has(subtaskKey(clientData.clientId, task.id))}
                        onToggleExpanded={() => toggleTaskExpanded(clientData.clientId, task.id)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {/* Métricas do dev — só leitura aqui: o alvo do dia à vista de
                manhã. O preenchimento acontece no check-out. */}
            {devMetrics.length > 0 && (
              <div className="space-y-1 pt-2">
                <Label className="flex items-center gap-2 text-sm">
                  <Target className="h-4 w-4" />
                  Minhas métricas
                  <span className="text-xs font-normal text-muted-foreground">
                    (todas as contas)
                  </span>
                </Label>
                {devMetrics.map((m) => (
                  <div key={m.id} className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-1.5">
                    <span className="flex-1 truncate text-sm">{devMetricLabel(m)}</span>
                    <Label htmlFor={`metric-${m.id}`} className="shrink-0 text-[11px] text-muted-foreground">
                      Meta de hoje
                    </Label>
                    <Input
                      id={`metric-${m.id}`}
                      type="number"
                      min={0}
                      value={m.target ?? ''}
                      onChange={(e) =>
                        setDevMetrics(prev =>
                          prev.map(x =>
                            x.id === m.id
                              ? { ...x, target: e.target.value === '' ? null : Number(e.target.value) }
                              : x,
                          ),
                        )
                      }
                      placeholder="s/ meta"
                      className="h-7 w-20 shrink-0 bg-background text-right text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Daily Goals */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-sm">
                <Target className="h-4 w-4" />
                Metas do Dia
              </Label>
              {(() => {
                const stdSubs = (key: string) =>
                  clientData.customGoals.filter((g) => g.parent_std_metric === key);
                // Com submetas, a meta padrão vira a SOMA delas (sobrescreve).
                const stdValue = (key: string, fallback: number) => {
                  const subs = stdSubs(key);
                  return subs.length > 0 ? subs.reduce((s, c) => s + (Number(c.daily_target) || 0), 0) : fallback;
                };
                const subList = (key: string) =>
                  stdSubs(key).length > 0 ? (
                    <div className="mt-1 space-y-0.5 border-t border-border/50 pt-1 text-left">
                      {stdSubs(key).map((c) => (
                        <div key={c.id} className="flex justify-between gap-1 text-[10px]">
                          <span className="min-w-0 truncate text-muted-foreground">{c.goal_name}</span>
                          <span className="tabular-nums">{c.daily_target}</span>
                        </div>
                      ))}
                    </div>
                  ) : null;
                return (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-muted rounded-lg p-2 text-center">
                      <Calendar className="h-3 w-3 mx-auto mb-1 text-primary" />
                      <div className="text-[10px] text-muted-foreground">Reuniões Marcadas</div>
                      <div className="font-semibold text-sm">{stdValue('meetings', goals.daily_meetings_scheduled)}</div>
                      {subList('meetings')}
                    </div>
                    <div className="bg-muted rounded-lg p-2 text-center">
                      <Target className="h-3 w-3 mx-auto mb-1 text-amber-500" />
                      <div className="text-[10px] text-muted-foreground">Leads Validados</div>
                      <div className="font-semibold text-sm">{stdValue('orders', goals.daily_orders)}</div>
                      {subList('orders')}
                    </div>
                    <div className="bg-muted rounded-lg p-2 text-center">
                      <Activity className="h-3 w-3 mx-auto mb-1 text-green-500" />
                      <div className="text-[10px] text-muted-foreground">Atividades</div>
                      <div className="font-semibold text-sm">{stdValue('revenue', goals.daily_activities)}</div>
                      {subList('revenue')}
                    </div>
                  </div>
                );
              })()}

              {/* Custom Goals — submetas aninhadas no pai (pai = soma) */}
              {clientData.customGoals.length > 0 && (() => {
                const all = clientData.customGoals;
                const childrenOf = (id: string) => all.filter((g) => g.parent_goal_id === id);
                // exclui submetas (de pai custom OU padrão) do nível superior
                const topLevel = all.filter((g) => !g.parent_goal_id && !g.parent_std_metric);
                if (topLevel.length === 0) return null;
                return (
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {topLevel.map((goal) => {
                      const children = childrenOf(goal.id);
                      const target = children.length
                        ? children.reduce((s, c) => s + (Number(c.daily_target) || 0), 0)
                        : goal.daily_target;
                      return (
                        <div key={goal.id} className="bg-muted rounded-lg p-2 text-center">
                          <div className="text-[10px] text-muted-foreground truncate">{goal.goal_name}</div>
                          <div className="font-semibold text-sm">{target}</div>
                          {children.length > 0 && (
                            <div className="mt-1 space-y-0.5 border-t border-border/50 pt-1 text-left">
                              {children.map((c) => (
                                <div key={c.id} className="flex justify-between gap-1 text-[10px]">
                                  <span className="min-w-0 truncate text-muted-foreground">{c.goal_name}</span>
                                  <span className="tabular-nums">{c.daily_target}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </>
        )}

        {/* Funnel Selection - only for non-developers */}
        {!clientData.isDeveloper && (
          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-sm">
              <Activity className="h-4 w-4" />
              Funis e Etapas
            </Label>
            
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">Funis:</span>
              <div className="grid grid-cols-2 gap-1">
                {clientData.pipelines.map((pipeline) => (
                  <div key={pipeline.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`pipeline-${clientData.clientId}-${pipeline.id}`}
                      checked={clientData.selectedPipelines.includes(pipeline.pipedrive_id)}
                      onCheckedChange={() => handlePipelineToggle(clientData.clientId, pipeline.pipedrive_id)}
                    />
                    <Label 
                      htmlFor={`pipeline-${clientData.clientId}-${pipeline.id}`} 
                      className="text-xs cursor-pointer truncate"
                    >
                      {pipeline.name}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            {clientData.selectedPipelines.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Etapas:</span>
                <div className="grid grid-cols-2 gap-1 max-h-24 overflow-y-auto border rounded-md p-2 bg-muted/30">
                  {filteredStages.map((stage) => (
                    <div key={stage.id} className="flex items-center space-x-2">
                      <Checkbox
                        id={`stage-${clientData.clientId}-${stage.id}`}
                        checked={clientData.selectedStages.includes(stage.id)}
                        onCheckedChange={() => handleStageToggle(clientData.clientId, stage.id)}
                      />
                      <Label 
                        htmlFor={`stage-${clientData.clientId}-${stage.id}`} 
                        className="text-xs cursor-pointer truncate"
                      >
                        {stage.name}
                      </Label>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Manager Direction */}
        {clientData.settings?.manager_direction && (
          <div className="space-y-1">
            <Label className="flex items-center gap-2 text-sm">
              <MessageSquare className="h-4 w-4" />
              Direcionamento do Gestor
            </Label>
            <div className="bg-primary/10 border border-primary/20 rounded-lg p-2 text-xs">
              {clientData.settings.manager_direction}
            </div>
          </div>
        )}

        {/* Manager Question */}
        {clientData.settings?.manager_question && (
          <div className="bg-accent/50 rounded-lg p-2">
            <Label className="text-xs font-medium">Pergunta do Gestor:</Label>
            <p className="text-xs text-muted-foreground italic">"{clientData.settings.manager_question}"</p>
          </div>
        )}
      </div>
    );
  };

  const renderConfirmationStep = () => {
    return (
      <div className="space-y-4">
        {/* Summary of all clients */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            Resumo dos Clientes
          </Label>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {Array.from(clientsData.values()).map((clientData) => {
              const goals = getGoalsForClient(clientData);
              return (
                <div key={clientData.clientId} className="p-2 bg-muted rounded-lg space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      <span className="font-medium text-sm">{clientData.clientName}</span>
                    </div>
                    <div className="flex gap-2 text-xs text-muted-foreground">
                      {clientData.isDeveloper ? (
                        (() => {
                          const selected = selectedDevTasks.get(clientData.clientId) || new Set<string>();
                          let subs = 0;
                          selected.forEach(taskId => {
                            subs += (devSubtasks.get(subtaskKey(clientData.clientId, taskId)) || []).length;
                          });
                          return (
                            <>
                              <span>{selected.size} tarefa(s)</span>
                              {subs > 0 && (
                                <>
                                  <span>•</span>
                                  <span>{subs} subtarefa(s)</span>
                                </>
                              )}
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <span>{goals.daily_meetings_scheduled} reuniões</span>
                          <span>•</span>
                          <span>{goals.daily_activities} ativ.</span>
                        </>
                      )}
                    </div>
                  </div>
                  {!clientData.isDeveloper && (
                    <ProspectBreakdownBadge
                      clientId={clientData.clientId}
                      start={format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd')}
                      end={format(new Date(), 'yyyy-MM-dd')}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Global Priorities */}
        {priorities.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <Label className="flex items-center gap-2">
              <ListChecks className="h-4 w-4" />
              Prioridades do Dia
            </Label>
            <div className="space-y-1 max-h-32 overflow-y-auto">
              {priorities.slice(0, 8).map((priority, index) => (
                <div key={priority.id} className="flex items-center gap-2 text-sm">
                  <Badge variant="outline" className="w-5 h-5 rounded-full p-0 flex items-center justify-center text-xs">
                    {index + 1}
                  </Badge>
                  <span className="truncate flex-1">{priority.title}</span>
                  {userClients.length > 1 && (
                    <Badge variant="secondary" className="text-[10px]">
                      {priority.client_name}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Global Can Achieve */}
        <div className="space-y-2 border-t pt-4">
          <Label>Acredita que consegue atingir as metas de hoje?</Label>
          <RadioGroup value={canAchieve} onValueChange={setCanAchieve} className="flex gap-4">
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="yes" id="unified-yes" />
              <Label htmlFor="unified-yes" className="cursor-pointer">Sim</Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="no" id="unified-no" />
              <Label htmlFor="unified-no" className="cursor-pointer">Não</Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="maybe" id="unified-maybe" />
              <Label htmlFor="unified-maybe" className="cursor-pointer">Talvez</Label>
            </div>
          </RadioGroup>
        </div>

        {/* Global Observation */}
        <div className="space-y-2">
          <Label htmlFor="unified-observation">Observações</Label>
          <Textarea
            id="unified-observation"
            placeholder="Alguma observação ou comentário sobre o dia?"
            value={observation}
            onChange={(e) => setObservation(e.target.value)}
            rows={3}
          />
        </div>
      </div>
    );
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return "Bom dia";
    if (hour >= 12 && hour < 18) return "Boa tarde";
    return "Boa noite";
  };

  const isLastStep = currentStep === totalSteps - 1;
  const isClientStep = currentStep < userClients.length;
  const currentClient = isClientStep ? userClients[currentStep] : null;
  const currentClientData = currentClient ? clientsData.get(currentClient.id) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-primary" />
            <span>
              {getGreeting()}! Check-in Diário
              <span className="block text-xs font-normal text-muted-foreground capitalize">
                {format(new Date(), "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {userClients.length > 1 
              ? `Passo ${currentStep + 1} de ${totalSteps} - ${isLastStep ? 'Confirmação' : currentClient?.name}`
              : 'Revise suas metas e prioridades para hoje'
            }
          </DialogDescription>
        </DialogHeader>

        {/* Progress bar for multi-client */}
        {userClients.length > 1 && (
          <div className="space-y-2">
            <Progress value={((currentStep + 1) / totalSteps) * 100} className="h-2" />
            <div className="flex justify-center gap-1">
              {userClients.map((client, index) => (
                <Badge 
                  key={client.id}
                  variant={index === currentStep ? "default" : index < currentStep ? "secondary" : "outline"}
                  className="text-[10px] px-2"
                >
                  {client.name}
                </Badge>
              ))}
              <Badge 
                variant={isLastStep ? "default" : "outline"}
                className="text-[10px] px-2"
              >
                ✓
              </Badge>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-2">Carregando dados dos clientes...</span>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            {/* Single client - simple view */}
            {userClients.length === 1 ? (
              <>
                {clientsData.get(userClients[0].id) && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Building2 className="h-4 w-4 text-primary" />
                      {userClients[0].name}
                    </div>
                    {renderClientSection(clientsData.get(userClients[0].id)!)}
                  </div>
                )}

                {/* Global Priorities for single client */}
                {priorities.length > 0 && (
                  <div className="space-y-2 border-t pt-4">
                    <Label className="flex items-center gap-2">
                      <ListChecks className="h-4 w-4" />
                      Prioridades do Dia
                    </Label>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {priorities.slice(0, 8).map((priority, index) => (
                        <div key={priority.id} className="flex items-center gap-2 text-sm">
                          <Badge variant="outline" className="w-5 h-5 rounded-full p-0 flex items-center justify-center text-xs">
                            {index + 1}
                          </Badge>
                          <span className="truncate flex-1">{priority.title}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Global Can Achieve for single client */}
                <div className="space-y-2 border-t pt-4">
                  <Label>Acredita que consegue atingir as metas de hoje?</Label>
                  <RadioGroup value={canAchieve} onValueChange={setCanAchieve} className="flex gap-4">
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="yes" id="unified-yes" />
                      <Label htmlFor="unified-yes" className="cursor-pointer">Sim</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="no" id="unified-no" />
                      <Label htmlFor="unified-no" className="cursor-pointer">Não</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="maybe" id="unified-maybe" />
                      <Label htmlFor="unified-maybe" className="cursor-pointer">Talvez</Label>
                    </div>
                  </RadioGroup>
                </div>

                {/* Global Observation for single client */}
                <div className="space-y-2">
                  <Label htmlFor="unified-observation">Observações</Label>
                  <Textarea
                    id="unified-observation"
                    placeholder="Alguma observação ou comentário sobre o dia?"
                    value={observation}
                    onChange={(e) => setObservation(e.target.value)}
                    rows={3}
                  />
                </div>
              </>
            ) : (
              // Multi-client wizard
              <>
                {isClientStep && currentClientData ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 p-3 bg-primary/10 rounded-lg">
                      <Building2 className="h-5 w-5 text-primary" />
                      <span className="font-semibold">{currentClient?.name}</span>
                    </div>
                    {renderClientSection(currentClientData)}
                  </div>
                ) : (
                  renderConfirmationStep()
                )}
              </>
            )}
          </div>
        )}

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {userClients.length > 1 && (
            <>
              <Button
                variant="outline"
                onClick={handleBack}
                disabled={currentStep === 0 || isSubmitting || isLoading}
                className="w-full sm:w-auto"
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Voltar
              </Button>
              {!isLastStep ? (
                <Button
                  onClick={handleNext}
                  disabled={isLoading}
                  className="w-full sm:w-auto"
                >
                  Próximo
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              ) : (
                <Button 
                  onClick={handleSubmit} 
                  disabled={isSubmitting || isLoading} 
                  className="w-full sm:w-auto"
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  {isSubmitting ? "Salvando..." : `Confirmar Check-in (${userClients.length} clientes)`}
                </Button>
              )}
            </>
          )}
          {userClients.length === 1 && (
            <Button 
              onClick={handleSubmit} 
              disabled={isSubmitting || isLoading} 
              className="w-full"
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {isSubmitting ? "Salvando..." : "Confirmar Check-in"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
