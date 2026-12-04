import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Sun, Moon, Target, Save, Loader2, Check, X, HelpCircle, Trash2, Plus, ListChecks, GripVertical, MessageSquare, ChevronDown, ChevronRight } from "lucide-react";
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
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { STD_ATIVIDADES, subGoalIds } from '@/lib/checkinStdGoals';
import { parseJsonField } from "@/lib/parseJsonField";
import {
  type DevSubtask,
  type DevTaskStatus,
  TASK_STATUS_LABEL,
  applyForecastChange,
  clearForecast,
  isDevTaskEntry,
  makeSubtask,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
  previousForecast,
  shortForecast,
  subtaskProgress,
} from "@/lib/devSubtasks";
import { DevMetricsPanel } from "./DevMetricsPanel";
import { ForecastDatePicker } from "./ForecastDatePicker";
import { pushCommonFieldsToSettings, pushManagerFieldsToSettings, diffCommonFields, notifyCheckinOwner, todayInTimezone, applyDevTaskSessionToTemplate } from "@/lib/checkinSync";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { fromISODate } from "@/lib/businessDays";
import { Checkbox } from "@/components/ui/checkbox";
import { parseCheckinJsonRecords } from "./checkinJson";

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

interface DevTaskRow {
  id: string;
  title: string;
  status: DevTaskStatus;
  /** Previsão de conclusão; só vale quando o status é 'in_progress'. */
  forecast_date?: string | null;
  /** Previsões anteriores — permite mostrar "editada, antes era X". */
  forecast_history?: string[];
  is_extra: boolean;
  start_time?: string;
  end_time?: string;
  /** Recorte do dia (ver src/lib/devSubtasks.ts). O gestor pode marcar/desmarcar
   *  e remover, mas nunca perde o que o dev escreveu ao salvar. */
  subtasks: DevSubtask[];
}

// Normalize a DB/JSON time value to the 'HH:MM' the input expects.
const toTimeInput = (v: unknown) => (v ? String(v).slice(0, 5) : "");

// Convert an ISO timestamp to a value suitable for <input type="datetime-local"> (local time).
const toDateTimeLocalInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const tz = d.getTimezoneOffset();
  const local = new Date(d.getTime() - tz * 60000);
  return local.toISOString().slice(0, 16);
};

// Convert the local datetime-local input back to an ISO timestamp.
const fromDateTimeLocalInput = (s: string): string | null => {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

interface CheckinLogData {
  id: string;
  user_id: string;
  client_id: string;
  log_date: string;
  checkin_at: string | null;
  checkout_at: string | null;
  checkin_can_achieve: boolean | null;
  checkin_observation: string | null;
  manager_direction?: string | null;
  manager_question?: string | null;
  daily_revenue_target: number;
  daily_meetings_target: number;
  daily_orders_target: number | null;
  checkout_revenue_achieved: number | null;
  checkout_meetings_achieved: number | null;
  checkout_orders_achieved: number | null;
  checkout_comments: string | null;
  checkout_difference_explanation: string | null;
  custom_goals_targets: CustomGoalTarget[] | null;
  checkout_custom_goals_achieved: CustomGoalAchieved[] | null;
  priorities?: CheckinPriority[] | null;
  client_name?: string;
}

interface CheckinPriority {
  id: string;
  title: string;
  type?: string;
  selected?: boolean;
  start_time?: string | null;
  end_time?: string | null;
  subtasks?: unknown;
  forecast_date?: string | null;
  forecast_history?: unknown;
}

function isCheckinTaskRecord(value: Record<string, unknown>): value is Record<string, unknown> & { id: string } {
  return typeof value.id === "string";
}

interface CheckinEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: CheckinLogData | null;
  onSave: () => void;
  /** When true, only the check-out tab is shown/editable (used by sales reps editing their own log). */
  checkoutOnly?: boolean;
}

/**
 * Subtarefa arrastável. A linha inteira é a alça, de propósito: o pedido foi
 * reordenar sem nenhuma pista visual, então não há ícone, borda nem cursor
 * próprio. O que preserva o clique do checkbox é a distância mínima do sensor.
 *
 * Só os `listeners` entram, sem os `attributes` do dnd-kit: eles trariam
 * role/tabIndex e o anel de foco do navegador, ou seja, mudança visual. O custo
 * é não ter reordenação por teclado nas subtarefas.
 */
function SortableSubtask({ id, children }: { id: string; children: React.ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      {...listeners}
      className="flex items-center gap-2 group"
    >
      {children}
    </div>
  );
}

function SortableDevTask({
  task,
  onTitleChange,
  onStatusChange,
  onForecastChange,
  onTimeChange,
  onRemove,
  onSubtaskDoneChange,
  onRemoveSubtask,
  onReorderSubtasks,
  subtaskDraft,
  onSubtaskDraftChange,
  onAddSubtask,
  expanded,
  onToggleExpanded,
}: {
  task: DevTaskRow;
  onTitleChange: (id: string, title: string) => void;
  onStatusChange: (id: string, status: DevTaskStatus) => void;
  onForecastChange: (id: string, value: string) => void;
  onTimeChange: (id: string, field: 'start_time' | 'end_time', value: string) => void;
  onRemove: (id: string) => void;
  onSubtaskDoneChange: (taskId: string, subtaskId: string, done: boolean) => void;
  onRemoveSubtask: (taskId: string, subtaskId: string) => void;
  onReorderSubtasks: (taskId: string, activeId: string, overId: string) => void;
  subtaskDraft: string;
  onSubtaskDraftChange: (taskId: string, value: string) => void;
  onAddSubtask: (taskId: string) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  // Distância mínima: na subtarefa a linha inteira é a alça, então sem isso um
  // clique no checkbox ou no X seria engolido pelo início do arrasto.
  const subtaskSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  const prog = subtaskProgress(task.subtasks);

  return (
    <div ref={setNodeRef} style={style} className="rounded-md border bg-muted/30 p-2">
    <div className="flex items-center gap-2">
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none text-muted-foreground shrink-0"
        title="Arraste para reordenar"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <Input
        value={task.title}
        onChange={(e) => onTitleChange(task.id, e.target.value)}
        placeholder="Nome da tarefa"
        className="h-9 bg-background flex-1"
      />
      {prog.total > 0 && (
        <Badge variant="secondary" className="text-[10px] tabular-nums shrink-0">{prog.label}</Badge>
      )}
      {task.forecast_date && !expanded && (
        <Badge variant="outline" className="shrink-0 border-amber-500/40 text-[10px] text-amber-700">
          até {shortForecast(task.forecast_date)}
        </Badge>
      )}
      {task.is_extra && (
        <Badge variant="outline" className="text-[10px]">extra</Badge>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0"
        onClick={onToggleExpanded}
        title={expanded ? 'Fechar detalhes' : 'Abrir detalhes'}
      >
        {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
        onClick={() => onRemove(task.id)}
        title="Apagar tarefa"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>

    {/* Status sempre visível: é a informação que o gestor mais consulta.
        Horários, previsão e subtarefas ficam atrás do dropdown. */}
    <div className="mt-1.5 ml-6 flex flex-wrap items-center gap-1.5">
      {(['done', 'in_progress', 'not_done'] as DevTaskStatus[]).map((s) => {
        const active = task.status === s;
        const tone =
          s === 'done'
            ? 'bg-green-500/15 text-green-700 border-green-500/40'
            : s === 'in_progress'
              ? 'bg-amber-500/15 text-amber-700 border-amber-500/40'
              : 'bg-destructive/10 text-destructive border-destructive/40';
        return (
          <button
            key={s}
            type="button"
            onClick={() => onStatusChange(task.id, s)}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              active ? tone : 'border-border text-muted-foreground hover:bg-background'
            }`}
          >
            {TASK_STATUS_LABEL[s]}
          </button>
        );
      })}
    </div>

    {expanded && (
    <>
    <div className="mt-1.5 ml-6 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">Horário</span>
      <Input
        type="time"
        value={task.start_time || ''}
        onChange={(e) => onTimeChange(task.id, 'start_time', e.target.value)}
        className="h-7 w-[5.5rem] px-1 text-xs bg-background"
        title="Início previsto"
      />
      <span className="text-muted-foreground text-xs">–</span>
      <Input
        type="time"
        value={task.end_time || ''}
        onChange={(e) => onTimeChange(task.id, 'end_time', e.target.value)}
        className="h-7 w-[5.5rem] px-1 text-xs bg-background"
        title="Fim previsto"
      />
      <span className="ml-2 text-[11px] text-muted-foreground">Previsão</span>
      <ForecastDatePicker
        value={task.forecast_date}
        onChange={(value) => onForecastChange(task.id, value)}
      />
      {previousForecast(task.forecast_history) && (
        <span
          className="rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
          title={`Previsões anteriores: ${(task.forecast_history ?? []).map(shortForecast).join(' → ')}`}
        >
          editada · antes {shortForecast(previousForecast(task.forecast_history))}
        </span>
      )}
    </div>

    {/* Recorte do dia. O gestor pode DECLARAR subtarefas aqui, não só corrigir
        as que o dev escreveu. */}
    <div className="mt-2 ml-6 space-y-1 pl-3">
      {/* DndContext próprio da tarefa: isola o arrasto da subtarefa do da lista
          de tarefas, que roda no contexto de fora. Sem isso, as tarefas se
          reorganizariam por baixo enquanto uma subtarefa é arrastada. */}
      <DndContext
        sensors={subtaskSensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id) {
            onReorderSubtasks(task.id, String(active.id), String(over.id));
          }
        }}
      >
      <SortableContext items={task.subtasks.map((s) => s.id)} strategy={verticalListSortingStrategy}>
      {task.subtasks.map((sub) => (
        <SortableSubtask key={sub.id} id={sub.id}>
          <Checkbox
            checked={sub.done}
            onCheckedChange={(checked) => onSubtaskDoneChange(task.id, sub.id, checked === true)}
            className="h-3.5 w-3.5"
          />
          <span className={`flex-1 text-xs ${sub.done ? '' : 'text-muted-foreground'}`}>{sub.title}</span>
          {sub.is_extra && <Badge variant="outline" className="shrink-0 text-[9px]">extra</Badge>}
          {sub.carried_over && !sub.is_extra && (
            <Badge variant="outline" className="shrink-0 text-[9px] text-amber-600 border-amber-600/40">
              de ontem
            </Badge>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
            onClick={() => onRemoveSubtask(task.id, sub.id)}
            title="Remover subtarefa"
          >
            <X className="h-3 w-3" />
          </Button>
        </SortableSubtask>
      ))}
      </SortableContext>
      </DndContext>
      <div className="flex gap-1 pt-0.5">
        <Input
          value={subtaskDraft}
          onChange={(e) => onSubtaskDraftChange(task.id, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddSubtask(task.id);
            }
          }}
          placeholder={task.subtasks.length === 0 ? 'Adicionar subtarefa...' : 'Adicionar outra...'}
          className="h-7 bg-background text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-7 w-7 shrink-0"
          onClick={() => onAddSubtask(task.id)}
          disabled={!subtaskDraft.trim()}
          title="Adicionar subtarefa"
        >
          <Plus className="h-3 w-3" />
        </Button>
      </div>
    </div>
    </>
    )}
    </div>
  );
}

export function CheckinEditDialog({
  open,
  onOpenChange,
  log,
  onSave,
  checkoutOnly = false,
}: CheckinEditDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState<'checkin' | 'checkout'>('checkin');
  
  // Check-in fields
  const [meetingsTarget, setMeetingsTarget] = useState(0);
  const [ordersTarget, setOrdersTarget] = useState(0);
  const [revenueTarget, setRevenueTarget] = useState(0);
  const [canAchieve, setCanAchieve] = useState<'yes' | 'no' | 'maybe'>('maybe');
  const [checkinObservation, setCheckinObservation] = useState('');
  // Campos comuns com a aba "Configurações" (espelhados na sincronização).
  const [direction, setDirection] = useState('');
  const [managerQuestion, setManagerQuestion] = useState('');
  
  // Check-out fields
  const [meetingsAchieved, setMeetingsAchieved] = useState(0);
  const [ordersAchieved, setOrdersAchieved] = useState(0);
  const [revenueAchieved, setRevenueAchieved] = useState(0);
  // Ids das submetas penduradas em "Atividades", da configuracao viva. Com elas,
  // o total deixa de ser digitado e passa a ser a soma. Ver checkinStdGoals.ts.
  const [subAtividades, setSubAtividades] = useState<string[]>([]);
  const [checkoutComments, setCheckoutComments] = useState('');
  const [differenceExplanation, setDifferenceExplanation] = useState('');

  // Editable checkout timestamp (local datetime-local input value)
  const [checkoutAt, setCheckoutAt] = useState('');
  
  // Custom goals
  const [customGoalsAchieved, setCustomGoalsAchieved] = useState<CustomGoalAchieved[]>([]);

  const { user, profile } = useAuth();

  // Developer task list (replaces metrics for developers)
  const [isDevLog, setIsDevLog] = useState(false);
  const [devTasks, setDevTasks] = useState<DevTaskRow[]>([]);
  // Snapshot of the task list when the dialog opened, used to diff on save.
  const [initialDevTasks, setInitialDevTasks] = useState<DevTaskRow[]>([]);
  // Rascunho do input "nova subtarefa", por id da tarefa.
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  // Tarefas com o detalhe aberto. Fechadas por padrão para a lista caber na tela.
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());

  const toggleTaskExpanded = (taskId: string) => {
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    if (log) {
      const priorities = Array.isArray(log.priorities) ? log.priorities : [];
      const devMode = priorities.some((priority) => priority.type === 'dev_task' || 'selected' in priority);
      setIsDevLog(devMode);

      if (devMode) {
        const achievedRaw = parseCheckinJsonRecords(log.checkout_custom_goals_achieved);
        // Só tarefas moram aqui. As métricas do dev ficam em developer_metrics,
        // fora do log por conta — o filtro é defensivo contra logs antigos.
        const achievedTasks = achievedRaw.filter(isDevTaskEntry).filter(isCheckinTaskRecord);
        const achievedById = new Map<string, Record<string, unknown>>();
        const extras: Record<string, unknown>[] = [];
        achievedTasks.forEach((task) => {
          if (task.is_extra) extras.push(task);
          else if (typeof task.id === "string") achievedById.set(task.id, task);
        });
        const base: DevTaskRow[] = priorities
          .filter((priority) => priority.type === 'dev_task' || priority.selected)
          .map((p) => {
            const match = achievedById.get(p.id);
            // O check-out é a fonte mais recente do recorte do dia; sem ele,
            // valem as subtarefas planejadas no check-in.
            const subsFromCheckout = parseSubtasks(match?.subtasks);
            return {
              id: p.id,
              title: typeof match?.title === "string" ? match.title : p.title,
              status: parseTaskStatus(match?.status),
              forecast_date: typeof match?.forecast_date === "string" ? match.forecast_date : null,
              forecast_history: parseForecastHistory(match?.forecast_history),
              is_extra: false,
              start_time: toTimeInput(match?.start_time ?? p.start_time),
              end_time: toTimeInput(match?.end_time ?? p.end_time),
              subtasks: subsFromCheckout.length > 0 ? subsFromCheckout : parseSubtasks(p.subtasks),
            };
          });
        const extraRows: DevTaskRow[] = extras.map((task) => ({
          id: typeof task.id === "string" ? task.id : crypto.randomUUID(),
          title: typeof task.title === "string" ? task.title : '',
          status: parseTaskStatus(task.status),
          forecast_date: typeof task.forecast_date === "string" ? task.forecast_date : null,
          forecast_history: parseForecastHistory(task.forecast_history),
          is_extra: true,
          start_time: toTimeInput(task.start_time),
          end_time: toTimeInput(task.end_time),
          subtasks: parseSubtasks(task.subtasks),
        }));
        const allTasks = [...base, ...extraRows];
        setDevTasks(allTasks);
        setInitialDevTasks(allTasks.map(t => ({ ...t })));
        setSubtaskDrafts({});
      } else {
        setDevTasks([]);
        setInitialDevTasks([]);
      }

      // Initialize check-in fields
      setMeetingsTarget(log.daily_meetings_target || 0);
      setOrdersTarget(log.daily_orders_target || 0);
      setRevenueTarget(log.daily_revenue_target || 0);
      setCanAchieve(
        log.checkin_can_achieve === true ? 'yes' : 
        log.checkin_can_achieve === false ? 'no' : 'maybe'
      );
      setCheckinObservation(log.checkin_observation || '');
      setDirection(log.manager_direction || '');
      setManagerQuestion(log.manager_question || '');

      // Initialize check-out fields
      setMeetingsAchieved(log.checkout_meetings_achieved || 0);
      setOrdersAchieved(log.checkout_orders_achieved || 0);
      setRevenueAchieved(log.checkout_revenue_achieved || 0);
      setCheckoutComments(log.checkout_comments || '');
      setDifferenceExplanation(log.checkout_difference_explanation || '');
      setCheckoutAt(toDateTimeLocalInput(log.checkout_at));
      
      // Initialize custom goals achieved — merge targets so daily_target is
      // always populated from custom_goals_targets (authoritative source of meta).
      {
        const achievedRaw = parseJsonField<CustomGoalAchieved>(log.checkout_custom_goals_achieved);
        const targetsRaw = parseJsonField<CustomGoalTarget>(log.custom_goals_targets);
        const targetById = new Map(targetsRaw.map((target) => [target.id, target]));
        const achievedById = new Map(achievedRaw.map((goal) => [goal.id, goal]));
        const merged: CustomGoalAchieved[] = [];
        // Preserve order from targets first (definition order), then any extras from achieved
        targetsRaw.forEach((target) => {
          const achieved = achievedById.get(target.id);
          merged.push({
            id: target.id,
            goal_name: target.goal_name ?? achieved?.goal_name ?? '',
            goal_type: target.goal_type ?? achieved?.goal_type ?? 'number',
            daily_target: Number(target.daily_target ?? achieved?.daily_target ?? 0),
            achieved: Number(achieved?.achieved ?? 0),
          });
        });
        achievedRaw.forEach((goal) => {
          if (!targetById.has(goal.id)) {
            merged.push({
              id: goal.id,
              goal_name: goal.goal_name ?? '',
              goal_type: goal.goal_type ?? 'number',
              daily_target: Number(goal.daily_target ?? 0),
              achieved: Number(goal.achieved ?? 0),
            });
          }
        });
        setCustomGoalsAchieved(merged);
      }
      
      // Set active tab based on what data exists
      if (checkoutOnly || log.checkout_at) {
        setActiveTab('checkout');
      } else {
        setActiveTab('checkin');
      }
    }
  }, [log, checkoutOnly]);

  useEffect(() => {
    if (!open || !log?.user_id || !log?.client_id) { setSubAtividades([]); return; }
    let cancelado = false;
    void (async () => {
      const { data } = await supabase
        .from('daily_checkin_goals')
        .select('id, parent_std_metric')
        .eq('user_id', log.user_id)
        .eq('client_id', log.client_id)
        .eq('is_active', true)
        .is('deleted_at', null);
      if (!cancelado) setSubAtividades(subGoalIds(data ?? [], STD_ATIVIDADES));
    })();
    return () => { cancelado = true; };
  }, [open, log]);

  // Soma viva das submetas de Atividades. Vale como valor exibido e como valor
  // gravado: assim a tela e o banco nunca discordam.
  const somaAtividades = customGoalsAchieved
    .filter((g) => subAtividades.includes(g.id))
    .reduce((s, g) => s + (Number(g.achieved) || 0), 0);
  const atividadesDerivada = subAtividades.length > 0;

  const notifyOwnerOfChanges = async (ownerId: string) => {
    const norm = (s: string) => (s || '').trim() || 'Sem título';
    const tnorm = (v?: string) => (v ? String(v).slice(0, 5) : '');
    const range = (x: { start: string; end: string }) =>
      (x.start || x.end) ? `${x.start || '--:--'}–${x.end || '--:--'}` : 'sem horário';
    // As subtarefas entram na comparação como uma assinatura textual: basta saber
    // que o recorte do dia daquela tarefa mudou para avisar o dono do check-in.
    const subsSig = (t: DevTaskRow) =>
      t.subtasks.map(s => `${norm(s.title)}:${s.done ? 1 : 0}`).join('|');
    // `done` continua no payload porque o CheckinEditedAlert o renderiza; a
    // comparação, porém, é feita sobre o status para captar done→em andamento.
    const row = (t: DevTaskRow) => ({
      id: t.id,
      title: norm(t.title),
      status: t.status,
      done: t.status === 'done',
      forecast: t.status === 'done' ? '' : (t.forecast_date || ''),
      start: tnorm(t.start_time),
      end: tnorm(t.end_time),
      subs: subsSig(t),
    });
    const before = initialDevTasks.map(row);
    const after = devTasks.map(row);
    const beforeMap = new Map(before.map(t => [t.id, t]));
    const afterMap = new Map(after.map(t => [t.id, t]));

    const added = after.filter(t => !beforeMap.has(t.id)).map(t => ({ title: t.title }));
    const removed = before.filter(t => !afterMap.has(t.id)).map(t => ({ title: t.title }));
    const renamed: { from: string; to: string }[] = [];
    const status_changed: { title: string; done: boolean }[] = [];
    const time_changes: { title: string; from: string; to: string }[] = [];
    let subtasksChanged = 0;
    after.forEach(t => {
      const b = beforeMap.get(t.id);
      if (!b) return;
      if (b.title !== t.title) renamed.push({ from: b.title, to: t.title });
      if (b.status !== t.status || b.forecast !== t.forecast) {
        status_changed.push({ title: t.title, done: t.done });
      }
      if (b.start !== t.start || b.end !== t.end) time_changes.push({ title: t.title, from: range(b), to: range(t) });
      if (b.subs !== t.subs) subtasksChanged++;
    });

    // Priority / order change: compare the sequence of tasks present in both
    // versions (ignoring additions/removals already accounted for above).
    const beforeOrder = before.filter(t => afterMap.has(t.id)).map(t => t.id).join('|');
    const afterOrder = after.filter(t => beforeMap.has(t.id)).map(t => t.id).join('|');
    const reordered = beforeOrder !== afterOrder;

    // Text fields (observation / comments). "Before" comes from the original
    // log object (which is never mutated); "after" from current state.
    const obsBefore = (log.checkin_observation || '').trim();
    const obsAfter = (checkinObservation || '').trim();
    const commentsBefore = (log.checkout_comments || '').trim();
    const commentsAfter = (checkoutComments || '').trim();
    const dirBefore = (log.manager_direction || '').trim();
    const dirAfter = (direction || '').trim();
    const qBefore = (log.manager_question || '').trim();
    const qAfter = (managerQuestion || '').trim();
    const text_changes: { field: string; from: string; to: string }[] = [];
    if (obsBefore !== obsAfter) text_changes.push({ field: 'Observação', from: obsBefore, to: obsAfter });
    if (commentsBefore !== commentsAfter) text_changes.push({ field: 'Comentários', from: commentsBefore, to: commentsAfter });
    if (dirBefore !== dirAfter) text_changes.push({ field: 'Direcionamento do dia', from: dirBefore, to: dirAfter });
    if (qBefore !== qAfter) text_changes.push({ field: 'Pergunta do gestor', from: qBefore, to: qAfter });

    const total = added.length + removed.length + renamed.length + status_changed.length
      + text_changes.length + time_changes.length + (reordered ? 1 : 0) + subtasksChanged;
    if (total === 0) return; // nothing meaningful changed

    const editorName = profile?.full_name || profile?.email || 'Alguém';
    const dateLabel = format(new Date(log.log_date + 'T12:00:00'), 'dd/MM', { locale: ptBR });
    const parts: string[] = [];
    if (added.length) parts.push(`${added.length} adicionada(s)`);
    if (removed.length) parts.push(`${removed.length} removida(s)`);
    if (renamed.length) parts.push(`${renamed.length} renomeada(s)`);
    if (status_changed.length) parts.push(`${status_changed.length} com status alterado`);
    if (time_changes.length) parts.push(`${time_changes.length} com horário alterado`);
    if (subtasksChanged) parts.push(`${subtasksChanged} com subtarefas alteradas`);
    if (reordered) parts.push('ordem alterada');
    if (text_changes.some(t => t.field === 'Observação')) parts.push('observação alterada');
    if (text_changes.some(t => t.field === 'Comentários')) parts.push('comentários alterados');
    if (text_changes.some(t => t.field === 'Direcionamento do dia')) parts.push('direcionamento alterado');
    if (text_changes.some(t => t.field === 'Pergunta do gestor')) parts.push('pergunta alterada');

    const baseRow = {
      user_id: ownerId,
      type: 'checkin_edited',
      title: 'Seu check-in foi atualizado',
      message: `${editorName} atualizou suas tarefas de ${dateLabel}: ${parts.join(', ')}.`,
      reference_id: log.id,
      reference_type: 'checkin_log',
    };
    const dataPayload = {
      editor_name: editorName,
      log_date: log.log_date,
      client_name: log.client_name || null,
      changes: { added, removed, renamed, status_changed, text_changes, time_changes, reordered },
      snapshot: after.map(t => ({ title: t.title, done: t.done, start_time: t.start, end_time: t.end })),
    };

    // Insert with the structured payload. If the `data` column is not present
    // yet (migration not applied), fall back to a notification without it so
    // the owner is still alerted (bell + blocking modal with the summary).
    const { error } = await supabase.from('notifications').insert({ ...baseRow, data: dataPayload });
    if (error) {
      console.warn('Notification insert with data failed; retrying without data column:', error);
      const retry = await supabase.from('notifications').insert(baseRow);
      if (retry.error) throw retry.error;
    }
  };

  const handleSave = async () => {
    if (!log) return;

    setIsSaving(true);
    try {
      let updateData: Record<string, unknown>;

      if (isDevLog) {
        // Developers manage a single unified task list. We persist both the
        // proposed list (priorities) and the done status
        // (checkout_custom_goals_achieved) regardless of checkout state, so the
        // list can be edited and tasks marked done even after the check-in.
        updateData = {
          checkin_can_achieve: canAchieve === 'yes' ? true : canAchieve === 'no' ? false : null,
          checkin_observation: checkinObservation || null,
          // Campos comuns com "Configurações" (sincronizam para devs também)
          manager_direction: direction || null,
          manager_question: managerQuestion || null,
          priorities: devTasks.map(t => ({
            id: t.id,
            title: t.title.trim() || 'Sem título',
            type: 'dev_task',
            start_time: t.start_time || null,
            end_time: t.end_time || null,
            subtasks: t.subtasks,
            // A previsão precisa existir nos DOIS arrays: a Reunião Diária lê
            // `priorities` no modo check-in e no fallback do check-out sem
            // fechamento. Gravar só no check-out fazia a data sumir da tela.
            forecast_date: t.status === 'done' ? null : (t.forecast_date || null),
            forecast_history: t.status === 'done' ? [] : (t.forecast_history ?? []),
          })),
          checkout_custom_goals_achieved: devTasks.map(t => ({
            id: t.id,
            title: t.title.trim() || 'Sem título',
            status: t.status,
            // Gravada em qualquer status menos "feita": o prazo pertence à tarefa
          // aberta, não ao estado "em andamento".
          forecast_date: t.status === 'done' ? null : (t.forecast_date || null),
          forecast_history: t.status === 'done' ? [] : (t.forecast_history ?? []),
            is_extra: t.is_extra,
            start_time: t.start_time || null,
            end_time: t.end_time || null,
            subtasks: t.subtasks,
          })),
          checkout_comments: checkoutComments || null,
        };
        if (log.checkout_at) {
          const newCheckoutAt = fromDateTimeLocalInput(checkoutAt);
          if (newCheckoutAt) updateData.checkout_at = newCheckoutAt;
        }
      } else {
        updateData = {
          // Check-in targets
          daily_meetings_target: meetingsTarget,
          daily_revenue_target: revenueTarget,
          daily_orders_target: ordersTarget,
          checkin_can_achieve: canAchieve === 'yes' ? true : canAchieve === 'no' ? false : null,
          checkin_observation: checkinObservation || null,
          // Campos comuns com "Configurações"
          manager_direction: direction || null,
          manager_question: managerQuestion || null,
        };

        // Custom goal targets (meta editável / remoção) — persist regardless of
        // whether check-out already exists, so managers can adjust metas and
        // remove cards even before the day is closed.
        updateData.custom_goals_targets = customGoalsAchieved.map(g => ({
          id: g.id,
          goal_name: g.goal_name,
          goal_type: g.goal_type,
          daily_target: g.daily_target,
        }));

        // Only update checkout-specific fields (achieved values) if checkout exists
        if (log.checkout_at) {
          updateData.checkout_meetings_achieved = meetingsAchieved;
          updateData.checkout_orders_achieved = ordersAchieved;
          updateData.checkout_revenue_achieved = atividadesDerivada ? somaAtividades : revenueAchieved;
          updateData.checkout_comments = checkoutComments || null;
          updateData.checkout_difference_explanation = differenceExplanation || null;
          const newCheckoutAt = fromDateTimeLocalInput(checkoutAt);
          if (newCheckoutAt) updateData.checkout_at = newCheckoutAt;

          // Achieved values (kept in sync with the visible cards)
          updateData.checkout_custom_goals_achieved = customGoalsAchieved;
        }
      }
      
      const { data: updatedData, error } = await supabase
        .from('daily_checkin_logs')
        .update(updateData as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Update"])
        .eq('id', log.id)
        .select('id');
      
      if (error) throw error;
      
      // Check if any rows were actually updated
      if (!updatedData || updatedData.length === 0) {
        toast.error("Sem permissão para atualizar este registro");
        console.error('Update returned 0 rows - permission denied or record not found');
        return;
      }

      // When someone other than the developer edits their dev task list, notify
      // the owner of the log with exactly what changed. Failure here must not
      // break the save, so it is isolated in its own try/catch.
      const ownerId = log.user_id;
      if (isDevLog) {
        const clientForSync = log.client_id;
        try {
          // Fuso do usuário/cliente para definir "hoje".
          let tz: string | null = null;
          if (ownerId && clientForSync) {
            const { data: tzRow } = await supabase
              .from('daily_checkin_settings')
              .select('timezone')
              .eq('user_id', ownerId)
              .eq('client_id', clientForSync)
              .maybeSingle();
            tz = tzRow?.timezone ?? null;
          }
          // Só o check-in do DIA ATUAL propaga para o modelo de tarefas e para as
          // Configurações. Espelha as adições/edições/remoções feitas nesta edição
          // (sem apagar tarefas do modelo que nem apareceram aqui) e sincroniza
          // direcionamento/pergunta.
          if (log.log_date === todayInTimezone(tz) && ownerId && clientForSync) {
            const beforeItems = initialDevTasks.map(t => ({ id: t.id, title: t.title, start_time: t.start_time, end_time: t.end_time }));
            const afterItems = devTasks.map(t => ({ id: t.id, title: t.title, start_time: t.start_time, end_time: t.end_time }));
            await applyDevTaskSessionToTemplate(ownerId, clientForSync, beforeItems, afterItems);
            await pushManagerFieldsToSettings(ownerId, clientForSync, direction || null, managerQuestion || null);
          }
        } catch (syncErr) {
          console.error('Falha ao sincronizar tarefas do dev com as Configurações:', syncErr);
          toast.warning('Check-in salvo, mas a sincronização com as Configurações falhou.');
        }

        if (ownerId && user?.id && ownerId !== user.id) {
          try {
            await notifyOwnerOfChanges(ownerId);
          } catch (notifyError) {
            console.error('Failed to notify owner of check-in edit:', notifyError);
            toast.warning('Alterações salvas, mas não foi possível notificar o dono do check-in.');
          }
        }
      }

      // Sincronização com as Configurações: os campos comuns (direcionamento,
      // pergunta, metas) só são propagados para a config viva quando o check-in
      // editado é o do DIA ATUAL. Restrito à edição completa do gestor
      // (checkoutOnly = edição do próprio check-out pelo rep, que não reconfigura
      // o usuário). O dono é avisado de qualquer alteração feita por outra pessoa.
      if (!isDevLog && !checkoutOnly) {
        const ownerForSync = log.user_id;
        const clientForSync = log.client_id;
        const after = {
          manager_direction: direction || null,
          manager_question: managerQuestion || null,
          daily_meetings_target: meetingsTarget,
          daily_orders_target: ordersTarget,
          daily_revenue_target: revenueTarget,
        };
        const before = {
          manager_direction: log.manager_direction ?? null,
          manager_question: log.manager_question ?? null,
          daily_meetings_target: log.daily_meetings_target || 0,
          daily_orders_target: log.daily_orders_target || 0,
          daily_revenue_target: log.daily_revenue_target || 0,
        };
        try {
          // Fuso do usuário/cliente para determinar "hoje" com precisão.
          let tz: string | null = null;
          if (ownerForSync && clientForSync) {
            const { data: tzRow } = await supabase
              .from('daily_checkin_settings')
              .select('timezone')
              .eq('user_id', ownerForSync)
              .eq('client_id', clientForSync)
              .maybeSingle();
            tz = tzRow?.timezone ?? null;
          }
          const isToday = log.log_date === todayInTimezone(tz);

          if (isToday && ownerForSync && clientForSync) {
            await pushCommonFieldsToSettings(ownerForSync, clientForSync, after);
          }
          await notifyCheckinOwner({
            ownerId: ownerForSync,
            editorId: user?.id,
            editorName: profile?.full_name || profile?.email || 'O gestor',
            logId: log.id,
            logDate: log.log_date,
            clientName: log.client_name,
            changes: diffCommonFields(before, after),
          });
        } catch (syncErr) {
          console.error('Falha ao sincronizar edição do check-in com as Configurações:', syncErr);
          toast.warning('Check-in salvo, mas a sincronização com as Configurações falhou.');
        }
      }

      toast.success("Check-in atualizado com sucesso!");
      onSave();
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving log:', error);
      toast.error("Erro ao salvar alterações");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCheckout = async () => {
    if (!log) return;

    const confirmed = window.confirm("Tem certeza que deseja apagar o check-out? Esta ação não pode ser desfeita.");
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const { data: updatedData, error } = await supabase
        .from('daily_checkin_logs')
        .update({
          checkout_at: null,
          checkout_meetings_achieved: null,
          checkout_orders_achieved: null,
          checkout_revenue_achieved: null,
          checkout_comments: null,
          checkout_difference_explanation: null,
          checkout_custom_goals_achieved: null,
        } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Update"])
        .eq('id', log.id)
        .select('id');

      if (error) throw error;

      if (!updatedData || updatedData.length === 0) {
        toast.error("Sem permissão para atualizar este registro");
        return;
      }

      toast.success("Check-out apagado com sucesso!");
      onSave();
      onOpenChange(false);
    } catch (error) {
      console.error('Error deleting checkout:', error);
      toast.error("Erro ao apagar check-out");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCustomGoalChange = (goalId: string, achieved: number) => {
    setCustomGoalsAchieved(prev =>
      prev.map(g => g.id === goalId ? { ...g, achieved } : g)
    );
  };

  const handleCustomGoalTargetChange = (goalId: string, daily_target: number) => {
    setCustomGoalsAchieved(prev =>
      prev.map(g => g.id === goalId ? { ...g, daily_target } : g)
    );
  };

  const handleRemoveCustomGoal = (goalId: string) => {
    const confirmed = window.confirm("Remover esta meta personalizada deste registro?");
    if (!confirmed) return;
    setCustomGoalsAchieved(prev => prev.filter(g => g.id !== goalId));
  };

  const handleAddTask = () => {
    setDevTasks(prev => [
      ...prev,
      { id: crypto.randomUUID(), title: '', status: 'not_done', forecast_date: null, is_extra: false, start_time: '', end_time: '', subtasks: [] },
    ]);
  };

  // O gestor corrige o recorte do dia, mas não o reescreve: marcar a tarefa aqui
  // NÃO cascateia para as subtarefas (ao contrário do check-out do próprio dev),
  // para não apagar o registro de o que exatamente foi feito.
  const handleSubtaskDoneChange = (taskId: string, subtaskId: string, done: boolean) => {
    setDevTasks(prev => prev.map(t => t.id === taskId
      ? { ...t, subtasks: t.subtasks.map(s => s.id === subtaskId ? { ...s, done } : s) }
      : t));
  };

  // A previsão só persiste no "Salvar" (o auto-save é exclusivo da troca de
  // status, para não gravar uma data pela metade enquanto o gestor digita).
  const handleTaskForecastChange = (taskId: string, value: string) => {
    setDevTasks(prev => prev.map(t => t.id === taskId
      ? { ...t, ...applyForecastChange(t.forecast_date, t.forecast_history, value || null) }
      : t));
  };

  const handleSubtaskDraftChange = (taskId: string, value: string) => {
    setSubtaskDrafts(prev => ({ ...prev, [taskId]: value }));
  };

  // Declarar uma subtarefa aqui é planejamento (entra não feita), não registro de
  // entrega — quem marca como feita é o dev no check-out ou o gestor no checkbox.
  // Só persiste ao salvar, igual à edição de título.
  const handleAddSubtask = (taskId: string) => {
    const title = (subtaskDrafts[taskId] || '').trim();
    if (!title) return;
    setDevTasks(prev => prev.map(t => t.id === taskId
      ? { ...t, subtasks: [...t.subtasks, makeSubtask(title)] }
      : t));
    setSubtaskDrafts(prev => ({ ...prev, [taskId]: '' }));
  };

  const handleRemoveSubtask = (taskId: string, subtaskId: string) => {
    setDevTasks(prev => prev.map(t => t.id === taskId
      ? { ...t, subtasks: t.subtasks.filter(s => s.id !== subtaskId) }
      : t));
  };

  const handleTaskTimeChange = (taskId: string, field: 'start_time' | 'end_time', value: string) => {
    setDevTasks(prev => prev.map(t => t.id === taskId ? { ...t, [field]: value } : t));
  };

  const handleRemoveTask = (taskId: string) => {
    setDevTasks(prev => prev.filter(t => t.id !== taskId));
  };

  const handleTaskTitleChange = (taskId: string, title: string) => {
    setDevTasks(prev => prev.map(t => t.id === taskId ? { ...t, title } : t));
  };

  // Persist only the task arrays (done status / order / times) without touching
  // the other check-in fields. Used for auto-save when a task is toggled done.
  const persistDevTasksList = async (list: DevTaskRow[]) => {
    if (!log) return;
    const { error } = await supabase
      .from('daily_checkin_logs')
      .update({
        priorities: list.map(t => ({
          id: t.id,
          title: t.title.trim() || 'Sem título',
          type: 'dev_task',
          start_time: t.start_time || null,
          end_time: t.end_time || null,
          subtasks: t.subtasks,
          // Também aqui: a Reunião Diária lê a previsão de `priorities`.
          forecast_date: t.status === 'done' ? null : (t.forecast_date || null),
          forecast_history: t.status === 'done' ? [] : (t.forecast_history ?? []),
        })),
        checkout_custom_goals_achieved: list.map(t => ({
          id: t.id,
          title: t.title.trim() || 'Sem título',
          status: t.status,
          // Gravada em qualquer status menos "feita": o prazo pertence à tarefa
          // aberta, não ao estado "em andamento".
          forecast_date: t.status === 'done' ? null : (t.forecast_date || null),
          forecast_history: t.status === 'done' ? [] : (t.forecast_history ?? []),
          is_extra: t.is_extra,
          start_time: t.start_time || null,
          end_time: t.end_time || null,
          subtasks: t.subtasks,
        })),
      } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Update"])
      .eq('id', log.id)
      .select('id');
    if (error) throw error;
  };

  const handleTaskStatusChange = (taskId: string, status: DevTaskStatus) => {
    // A previsão só zera ao concluir: "não feita" mantém o prazo, porque a
    // tarefa continua aberta e volta amanhã com ele.
    const next = devTasks.map(t => t.id === taskId
      ? { ...t, status, ...(status === 'done' ? clearForecast() : {}) }
      : t);
    setDevTasks(next);
    // Auto-save immediately: marking done must persist without the Save button.
    // The DB trigger stamps the completion time and notifies owners/developers.
    persistDevTasksList(next)
      .then(() => { onSave(); })
      .catch((e) => {
        console.error('Auto-save of task status failed:', e);
        toast.error('Não foi possível salvar o status da tarefa.');
      });
  };

  const handleTaskReorder = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDevTasks(prev => {
      const oldIndex = prev.findIndex(t => t.id === active.id);
      const newIndex = prev.findIndex(t => t.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  // Subtarefa se move só dentro da própria tarefa — o DndContext de cada tarefa
  // é isolado, então nem existe como soltar numa vizinha.
  const handleSubtaskReorder = (taskId: string, activeId: string, overId: string) => {
    setDevTasks(prev =>
      prev.map(t => {
        if (t.id !== taskId) return t;
        const oldIndex = t.subtasks.findIndex(s => s.id === activeId);
        const newIndex = t.subtasks.findIndex(s => s.id === overId);
        if (oldIndex === -1 || newIndex === -1) return t;
        return { ...t, subtasks: arrayMove(t.subtasks, oldIndex, newIndex) };
      })
    );
  };

  const formatValue = (value: number, type: string) => {
    if (type === 'currency') {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
    }
    if (type === 'percentage') return `${value}%`;
    return Math.round(value).toString();
  };

  if (!log) return null;

  const customGoalsTargets = parseJsonField<CustomGoalTarget>(log.custom_goals_targets);
  const hasCheckin = !!log.checkin_at;
  const hasCheckout = !!log.checkout_at;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b">
          <DialogTitle className="text-lg font-semibold">
            {checkoutOnly ? 'Editar Check-out' : 'Editar Check-in/Check-out'}
          </DialogTitle>
          <DialogDescription className="flex items-center gap-2 pt-1">
            {log.client_name && (
              <Badge variant="outline">{log.client_name}</Badge>
            )}
            <span className="text-sm text-muted-foreground">
              {/* fromISODate, e não new Date(str): a string "yyyy-MM-dd" é lida
                  como meia-noite UTC, que em Brasília cai no dia ANTERIOR às 21h.
                  Era por isso que o log de segunda 24 abria como "23 de agosto". */}
              {format(fromISODate(log.log_date), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </span>
          </DialogDescription>
        </DialogHeader>

        {isDevLog ? (
          <div className="px-6 pt-4 space-y-6 pb-2">
            {/* Lista única de tarefas para Developers */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-primary" />
                    Tarefas
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Marque o que foi feito, edite o nome, reordene (arraste pela alça), adicione ou
                    remova tarefas. Em cada tarefa, declare as subtarefas do dia.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={handleAddTask} className="gap-1 shrink-0">
                  <Plus className="h-4 w-4" />
                  Adicionar
                </Button>
              </div>

              {devTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground italic text-center py-6 border border-dashed rounded-md">
                  Nenhuma tarefa. Clique em "Adicionar" para criar a primeira.
                </p>
              ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleTaskReorder}>
                  <SortableContext items={devTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2">
                      {devTasks.map((task) => (
                        <SortableDevTask
                          key={task.id}
                          task={task}
                          onTitleChange={handleTaskTitleChange}
                          onStatusChange={handleTaskStatusChange}
                          onForecastChange={handleTaskForecastChange}
                          onTimeChange={handleTaskTimeChange}
                          onRemove={handleRemoveTask}
                          onSubtaskDoneChange={handleSubtaskDoneChange}
                          onRemoveSubtask={handleRemoveSubtask}
                          onReorderSubtasks={handleSubtaskReorder}
                          subtaskDraft={subtaskDrafts[task.id] || ''}
                          onSubtaskDraftChange={handleSubtaskDraftChange}
                          onAddSubtask={handleAddSubtask}
                          expanded={expandedTasks.has(task.id)}
                          onToggleExpanded={() => toggleTaskExpanded(task.id)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </section>

            {/* Métricas do dia: não moram no log (são do time e somam as
                contas), então são buscadas por usuário + data. */}
            <DevMetricsPanel userId={log.user_id} logDate={log.log_date} />

            <div className="border-t" />

            {/* Observação */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Observação</h3>
              <Textarea
                value={checkinObservation}
                onChange={(e) => setCheckinObservation(e.target.value)}
                placeholder="Observações sobre o dia..."
                rows={3}
                className="resize-none"
              />
            </section>

            {/* Comentários */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Comentários</h3>
              <Textarea
                value={checkoutComments}
                onChange={(e) => setCheckoutComments(e.target.value)}
                placeholder="Comentários sobre o dia..."
                rows={2}
                className="resize-none"
              />
            </section>

            {/* Direcionamento do dia (sincroniza com Configurações) */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                Direcionamento do dia
              </h3>
              <Textarea
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                placeholder="Direcionamento ou mensagem para o dev ver no check-in..."
                rows={2}
                className="resize-none"
              />
            </section>

            {/* Pergunta do gestor (sincroniza com Configurações) */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-primary" />
                Pergunta do gestor
              </h3>
              <Textarea
                value={managerQuestion}
                onChange={(e) => setManagerQuestion(e.target.value)}
                placeholder="Pergunta que o dev deve responder no check-in..."
                rows={2}
                className="resize-none"
              />
            </section>

            {hasCheckout && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Horário do Check-out</h3>
                <div className="flex items-center gap-2">
                  <Input
                    type="datetime-local"
                    value={checkoutAt}
                    onChange={(e) => setCheckoutAt(e.target.value)}
                    className="h-9 bg-background max-w-[240px]"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCheckoutAt(toDateTimeLocalInput(new Date().toISOString()))}
                  >
                    Refazer como agora
                  </Button>
                </div>
              </section>
            )}

            {hasCheckout && (
              <div className="pt-2 border-t flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDeleteCheckout}
                  disabled={isDeleting || isSaving}
                  className="text-xs text-muted-foreground hover:text-destructive"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <Trash2 className="h-3 w-3 mr-1" />
                  )}
                  Apagar Check-out
                </Button>
              </div>
            )}
          </div>
        ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'checkin' | 'checkout')}
          className="px-6 pt-4"
        >
          {!checkoutOnly && (
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="checkin" disabled={!hasCheckin} className="gap-1">
                <Sun className="h-4 w-4" />
                Check-in
              </TabsTrigger>
              <TabsTrigger value="checkout" disabled={!hasCheckout} className="gap-1">
                <Moon className="h-4 w-4" />
                Check-out
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="checkin" className="space-y-6 mt-5 pb-2">
            {isDevLog ? (
              <section className="space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    Tarefas Propostas
                  </h3>
                  <p className="text-xs text-muted-foreground">Edite o nome das tarefas planejadas para o dia.</p>
                </div>
                {devTasks.filter(t => !t.is_extra).length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">Nenhuma tarefa proposta neste check-in.</p>
                ) : (
                  <div className="space-y-2">
                    {devTasks.filter(t => !t.is_extra).map((task) => (
                      <div key={task.id} className="flex items-center gap-2">
                        <Input
                          value={task.title}
                          onChange={(e) => setDevTasks(prev => prev.map(t => t.id === task.id ? { ...t, title: e.target.value } : t))}
                          className="h-9"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : (
            <>
            {/* Metas do Dia */}
            <section className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Target className="h-4 w-4 text-primary" />
                  Metas do Dia
                </h3>
                <p className="text-xs text-muted-foreground">Defina os números planejados para o dia.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Reuniões Marcadas</Label>
                  <Input
                    type="number"
                    value={meetingsTarget}
                    onChange={(e) => setMeetingsTarget(parseInt(e.target.value) || 0)}
                    min={0}
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Leads Validados</Label>
                  <Input
                    type="number"
                    value={ordersTarget}
                    onChange={(e) => setOrdersTarget(parseInt(e.target.value) || 0)}
                    min={0}
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Atividades</Label>
                  <Input
                    type="number"
                    value={revenueTarget}
                    onChange={(e) => setRevenueTarget(parseInt(e.target.value) || 0)}
                    min={0}
                    className="h-10"
                  />
                </div>
              </div>
            </section>

          {customGoalsAchieved.length > 0 && (
            <>
              <div className="border-t" />
              <section className="space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold">Metas Personalizadas</h3>
                  <p className="text-xs text-muted-foreground">Defina as metas customizadas do dia.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {customGoalsAchieved.map((goal) => (
                    <div key={goal.id} className="space-y-1.5 p-3 rounded-lg border bg-muted/30">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs font-medium truncate flex-1">{goal.goal_name}</Label>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveCustomGoal(goal.id)}
                          className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                          title="Remover este card"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                      <Input
                        type="number"
                        value={goal.daily_target}
                        onChange={(e) => handleCustomGoalTargetChange(goal.id, parseFloat(e.target.value) || 0)}
                        min={0}
                        step={goal.goal_type === 'currency' ? 0.01 : 1}
                        className="h-10 bg-background"
                      />
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

            <div className="border-t" />

            {/* Consegue atingir? */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Consegue atingir a meta?</h3>
              <RadioGroup
                value={canAchieve}
                onValueChange={(v) => setCanAchieve(v as 'yes' | 'no' | 'maybe')}
                className="grid grid-cols-3 gap-2"
              >
                {[
                  { v: 'yes', label: 'Sim', icon: <Check className="h-4 w-4 text-green-500" /> },
                  { v: 'no', label: 'Não', icon: <X className="h-4 w-4 text-destructive" /> },
                  { v: 'maybe', label: 'Talvez', icon: <HelpCircle className="h-4 w-4 text-muted-foreground" /> },
                ].map(opt => (
                  <label
                    key={opt.v}
                    htmlFor={opt.v}
                    className="flex items-center justify-center gap-2 border rounded-md px-3 py-2 cursor-pointer hover:bg-accent transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent"
                  >
                    <RadioGroupItem value={opt.v} id={opt.v} className="sr-only" />
                    {opt.icon}
                    <span className="text-sm">{opt.label}</span>
                  </label>
                ))}
              </RadioGroup>
            </section>

            <div className="border-t" />

            {/* Direcionamento do dia (sincroniza com Configurações) */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                Direcionamento do dia
              </h3>
              <p className="text-xs text-muted-foreground">
                Sincroniza com a aba Configurações do usuário.
              </p>
              <Textarea
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                placeholder="Direcionamento ou mensagem para o rep ver no check-in..."
                rows={3}
                className="resize-none"
              />
            </section>

            {/* Pergunta do gestor (sincroniza com Configurações) */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-primary" />
                Pergunta do gestor
              </h3>
              <Textarea
                value={managerQuestion}
                onChange={(e) => setManagerQuestion(e.target.value)}
                placeholder="Pergunta que o rep deve responder no check-in..."
                rows={2}
                className="resize-none"
              />
            </section>

            <div className="border-t" />
            </>
            )}

            {/* Observação */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Observação</h3>
              <Textarea
                value={checkinObservation}
                onChange={(e) => setCheckinObservation(e.target.value)}
                placeholder="Observações sobre o dia..."
                rows={3}
                className="resize-none"
              />
            </section>
          </TabsContent>

          <TabsContent value="checkout" className="space-y-6 mt-5 pb-2">
            {isDevLog ? (
              <section className="space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    Tarefas do Dia
                  </h3>
                  <p className="text-xs text-muted-foreground">Marque as tarefas concluídas e edite o nome quando necessário.</p>
                </div>
                {devTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">Nenhuma tarefa registrada.</p>
                ) : (
                  <div className="space-y-2">
                    {devTasks.map((task) => (
                      <div key={task.id} className="flex items-center gap-2 p-2 rounded-md border bg-muted/30">
                        <Checkbox
                          checked={task.status === 'done'}
                          onCheckedChange={(checked) => setDevTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: checked === true ? 'done' : 'not_done' } : t))}
                        />
                        <Input
                          value={task.title}
                          onChange={(e) => setDevTasks(prev => prev.map(t => t.id === task.id ? { ...t, title: e.target.value } : t))}
                          className="h-9 bg-background"
                        />
                        {task.is_extra && (
                          <Badge variant="outline" className="text-[10px]">extra</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : (
            <>
            {/* Resultados do Dia */}
            <section className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Target className="h-4 w-4 text-primary" />
                  Resultados do Dia
                </h3>
                <p className="text-xs text-muted-foreground">Valores realmente atingidos no dia.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5 p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label className="text-xs font-medium">Reuniões Marcadas</Label>
                    <span className="text-[10px] text-muted-foreground">meta: {meetingsTarget}</span>
                  </div>
                  <Input
                    type="number"
                    value={meetingsAchieved}
                    onChange={(e) => setMeetingsAchieved(parseInt(e.target.value) || 0)}
                    min={0}
                    className="h-10 bg-background"
                  />
                </div>
                <div className="space-y-1.5 p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label className="text-xs font-medium">Leads Validados</Label>
                    <span className="text-[10px] text-muted-foreground">meta: {ordersTarget}</span>
                  </div>
                  <Input
                    type="number"
                    value={ordersAchieved}
                    onChange={(e) => setOrdersAchieved(parseInt(e.target.value) || 0)}
                    min={0}
                    className="h-10 bg-background"
                  />
                </div>
                <div className="space-y-1.5 p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label className="text-xs font-medium">Atividades</Label>
                    <span className="text-[10px] text-muted-foreground">
                      {atividadesDerivada ? 'soma das submetas' : `meta: ${revenueTarget}`}
                    </span>
                  </div>
                  <Input
                    type="number"
                    value={atividadesDerivada ? somaAtividades : revenueAchieved}
                    onChange={(e) => setRevenueAchieved(parseInt(e.target.value) || 0)}
                    readOnly={atividadesDerivada}
                    tabIndex={atividadesDerivada ? -1 : undefined}
                    min={0}
                    className={`h-10 bg-background ${atividadesDerivada ? 'cursor-default opacity-90' : ''}`}
                  />
                </div>
              </div>
            </section>

            {/* Metas Personalizadas */}
            {customGoalsAchieved.length > 0 && (
              <>
                <div className="border-t" />
                <section className="space-y-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold">Metas Personalizadas</h3>
                    <p className="text-xs text-muted-foreground">Resultados das metas customizadas do dia.</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {customGoalsAchieved.map((goal) => (
                      <div key={goal.id} className="space-y-1.5 p-3 rounded-lg border bg-muted/30 relative group">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs font-medium truncate flex-1">{goal.goal_name}</Label>
                          <span className="text-[10px] text-muted-foreground shrink-0">meta: {goal.daily_target}</span>
                        </div>
                        <Input
                          type="number"
                          value={goal.achieved}
                          onChange={(e) => handleCustomGoalChange(goal.id, parseFloat(e.target.value) || 0)}
                          min={0}
                          step={goal.goal_type === 'currency' ? 0.01 : 1}
                          className="h-10 bg-background"
                        />
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            <div className="border-t" />

            {/* Explicação + Comentários */}
            <section className="grid grid-cols-1 gap-4">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Explicação das Diferenças</h3>
                <Textarea
                  value={differenceExplanation}
                  onChange={(e) => setDifferenceExplanation(e.target.value)}
                  placeholder="Por que os resultados foram diferentes das metas?"
                  rows={2}
                  className="resize-none"
                />
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Comentários</h3>
                <Textarea
                  value={checkoutComments}
                  onChange={(e) => setCheckoutComments(e.target.value)}
                  placeholder="Comentários sobre o dia..."
                  rows={2}
                  className="resize-none"
                />
              </div>
            </section>
            </>
            )}

            {isDevLog && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Comentários</h3>
                <Textarea
                  value={checkoutComments}
                  onChange={(e) => setCheckoutComments(e.target.value)}
                  placeholder="Comentários sobre o dia..."
                  rows={2}
                  className="resize-none"
                />
              </section>
            )}

            {/* Apagar Check-out */}
            <section className="space-y-2 pt-2 border-t">
              <h3 className="text-sm font-semibold">Horário do Check-out</h3>
              <div className="flex items-center gap-2">
                <Input
                  type="datetime-local"
                  value={checkoutAt}
                  onChange={(e) => setCheckoutAt(e.target.value)}
                  className="h-9 bg-background max-w-[240px]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCheckoutAt(toDateTimeLocalInput(new Date().toISOString()))}
                >
                  Refazer como agora
                </Button>
              </div>
            </section>

            <div className="pt-2 border-t flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDeleteCheckout}
                disabled={isDeleting || isSaving}
                className="text-xs text-muted-foreground hover:text-destructive"
              >
                {isDeleting ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <Trash2 className="h-3 w-3 mr-1" />
                )}
                Apagar Check-out
              </Button>
            </div>
          </TabsContent>
        </Tabs>
        )}

        <DialogFooter className="px-6 py-4 border-t bg-muted/20">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
