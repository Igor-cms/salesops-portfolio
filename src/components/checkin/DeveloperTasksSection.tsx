import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, GripVertical, ListChecks, ChevronDown, ChevronRight, Check, X, RotateCcw } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { parseCheckinJsonRecords, type CheckinJsonRecord } from "./checkinJson";
import { useAuth } from "@/contexts/AuthContext";
import { syncTemplateToOpenDevLog, devTaskChanges, insertCheckinEditedNotification } from "@/lib/checkinSync";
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

interface DevTask {
  id?: string;
  title: string;
  description: string;
  sort_order: number;
  start_time?: string;
  end_time?: string;
  is_new?: boolean;
  completed_yesterday?: boolean;
}

// Normalize a DB time value ('HH:MM:SS' | null) to the 'HH:MM' the input uses.
const toTimeInput = (v: unknown) => (typeof v === "string" ? v.slice(0, 5) : "");

interface PreviousTask {
  id: string;
  title: string;
  status: "done" | "not_done";
}

interface DeveloperTasksSectionProps {
  memberId: string;
  clientId: string;
}

function SortableTaskItem({
  task,
  index,
  onUpdate,
  onRemove,
}: {
  task: DevTask;
  index: number;
  onUpdate: (index: number, field: keyof DevTask, value: string) => void;
  onRemove: (index: number) => void;
}) {
  const [descOpen, setDescOpen] = useState(!!task.description);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id || `new-${index}` });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // Completed yesterday tasks are shown struck through and non-editable
  if (task.completed_yesterday) {
    return (
      <div ref={setNodeRef} style={style} className="flex flex-col gap-1 p-2 border rounded-lg bg-muted/50 opacity-60">
        <div className="flex items-center gap-2">
          <Check className="h-4 w-4 text-primary shrink-0" />
          <span className="flex-1 text-sm line-through text-muted-foreground">{task.title}</span>
        </div>
        {task.description && (
          <span className="text-xs line-through text-muted-foreground ml-6">{task.description}</span>
        )}
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={style} className="flex flex-col gap-1 p-2 border rounded-lg bg-background">
      <div className="flex items-center gap-2">
        <button {...attributes} {...listeners} className="cursor-grab touch-none">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <Input
            type="time"
            value={task.start_time || ""}
            onChange={(e) => onUpdate(index, "start_time", e.target.value)}
            className="h-8 w-[5.5rem] px-1 text-xs"
            title="Início previsto"
          />
          <span className="text-muted-foreground text-xs">–</span>
          <Input
            type="time"
            value={task.end_time || ""}
            onChange={(e) => onUpdate(index, "end_time", e.target.value)}
            className="h-8 w-[5.5rem] px-1 text-xs"
            title="Fim previsto"
          />
        </div>
        <Input
          value={task.title}
          onChange={(e) => onUpdate(index, "title", e.target.value)}
          placeholder="Nome da tarefa"
          className="flex-1 h-8"
        />
        <Collapsible open={descOpen} onOpenChange={setDescOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              {descOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </Button>
          </CollapsibleTrigger>
        </Collapsible>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-destructive"
          onClick={() => onRemove(index)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {descOpen && (
        <Textarea
          value={task.description}
          onChange={(e) => onUpdate(index, "description", e.target.value)}
          placeholder="Descrição (opcional)"
          rows={2}
          className="ml-6"
        />
      )}
    </div>
  );
}

function PreviousDayTasks({
  previousTasks,
  onReAdd,
}: {
  previousTasks: PreviousTask[];
  onReAdd: (title: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const incompleteTasks = previousTasks.filter((t) => t.status === "not_done");
  const completedTasks = previousTasks.filter((t) => t.status === "done");

  const handleReAddAll = () => {
    incompleteTasks.forEach((t) => onReAdd(t.title));
    toast.success(`${incompleteTasks.length} tarefa(s) adicionada(s)`);
  };

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="flex items-center justify-between">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1 px-1 text-muted-foreground hover:text-foreground">
            {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            <span className="text-xs font-medium">Tarefas do dia anterior</span>
            {incompleteTasks.length > 0 && (
              <span className="text-xs text-destructive font-semibold ml-1">
                ({incompleteTasks.length} pendente{incompleteTasks.length > 1 ? "s" : ""})
              </span>
            )}
          </Button>
        </CollapsibleTrigger>
        {incompleteTasks.length > 0 && isOpen && (
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={handleReAddAll}>
            <RotateCcw className="h-3 w-3" />
            Adicionar todas pendentes
          </Button>
        )}
      </div>
      <CollapsibleContent>
        <div className="space-y-1 mt-2 ml-1">
          {incompleteTasks.map((task) => (
            <div key={task.id} className="flex items-center gap-2 p-1.5 rounded border border-destructive/20 bg-destructive/5">
              <X className="h-3.5 w-3.5 text-destructive shrink-0" />
              <span className="text-sm flex-1 text-destructive">{task.title}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-primary hover:bg-primary/10"
                onClick={() => onReAdd(task.title)}
                title="Adicionar ao dia atual"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          {completedTasks.map((task) => (
            <div key={task.id} className="flex items-center gap-2 p-1.5 rounded bg-muted/50">
              <Check className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="text-sm flex-1 line-through text-muted-foreground">{task.title}</span>
            </div>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function DeveloperTasksSection({ memberId, clientId }: DeveloperTasksSectionProps) {
  const { user, profile } = useAuth();
  const [tasks, setTasks] = useState<DevTask[]>([]);
  const [tasksToDelete, setTasksToDelete] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [previousTasks, setPreviousTasks] = useState<PreviousTask[]>([]);
  const [completedYesterdayIds, setCompletedYesterdayIds] = useState<Set<string>>(new Set());

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    loadAll();
  }, [memberId, clientId]);

  const loadAll = async () => {
    const doneIds = await fetchPreviousDayTasks();
    await fetchTasks(doneIds);
  };

  const fetchTasks = async (doneIds: Set<string>) => {
    const { data } = await supabase
      .from("developer_checkin_tasks")
      .select("*")
      .eq("user_id", memberId)
      .eq("client_id", clientId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    const loadedTasks: DevTask[] = (data || []).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description || "",
      sort_order: t.sort_order,
      start_time: toTimeInput("start_time" in t ? t.start_time : null),
      end_time: toTimeInput("end_time" in t ? t.end_time : null),
      completed_yesterday: doneIds.has(t.id),
    }));

    // Sort: active tasks first, completed yesterday at the end
    loadedTasks.sort((a, b) => {
      if (a.completed_yesterday && !b.completed_yesterday) return 1;
      if (!a.completed_yesterday && b.completed_yesterday) return -1;
      return 0;
    });

    setTasks(loadedTasks);
    setTasksToDelete([]);
  };

  const fetchPreviousDayTasks = async (): Promise<Set<string>> => {
    const { data } = await supabase
      .from("daily_checkin_logs")
      .select("checkout_custom_goals_achieved, priorities")
      .eq("user_id", memberId)
      .eq("client_id", clientId)
      .not("checkout_at", "is", null)
      .order("log_date", { ascending: false })
      .limit(1);

    if (data && data.length > 0) {
      const log = data[0];
      const goalsArray = parseCheckinJsonRecords(log.checkout_custom_goals_achieved);
      const priorities = parseCheckinJsonRecords(log.priorities);

      const completedIds = new Set<string>();
      const goalsMap = new Map<string, CheckinJsonRecord>();
      goalsArray.forEach((goal) => {
        if (typeof goal.id === "string") goalsMap.set(goal.id, goal);
      });

      if (priorities.length > 0) {
        const taskResults: PreviousTask[] = priorities
          .filter((priority): priority is CheckinJsonRecord & { id: string; title: string } =>
            typeof priority.id === "string" && typeof priority.title === "string")
          .map((priority) => {
            const goalEntry = goalsMap.get(priority.id);
            const isDone = goalEntry?.status === "done";
            if (isDone) {
              completedIds.add(priority.id);
            }
            return {
              id: priority.id,
              title: priority.title,
              status: isDone ? "done" as const : "not_done" as const,
            };
          });
        setPreviousTasks(taskResults);
      }

      setCompletedYesterdayIds(completedIds);
      return completedIds;
    } else {
      setCompletedYesterdayIds(new Set());
      return new Set();
    }
  };

  const handleAdd = (prefillTitle?: string) => {
    setTasks([
      ...tasks,
      { title: prefillTitle || "", description: "", sort_order: tasks.length, start_time: "", end_time: "", is_new: true },
    ]);
  };

  const handleUpdate = (index: number, field: keyof DevTask, value: string) => {
    const updated = [...tasks];
    updated[index] = { ...updated[index], [field]: value };
    setTasks(updated);
  };

  const handleRemove = (index: number) => {
    const task = tasks[index];
    if (task.id) setTasksToDelete([...tasksToDelete, task.id]);
    setTasks(tasks.filter((_, i) => i !== index));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const activeTasks = tasks.filter(t => !t.completed_yesterday);
    const completedTasks = tasks.filter(t => t.completed_yesterday);

    const oldIndex = activeTasks.findIndex((t) => (t.id || `new-${tasks.indexOf(t)}`) === active.id);
    const newIndex = activeTasks.findIndex((t) => (t.id || `new-${tasks.indexOf(t)}`) === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    setTasks([...arrayMove(activeTasks, oldIndex, newIndex), ...completedTasks]);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Collect IDs of completed-yesterday tasks to delete
      const completedTaskIds = tasks
        .filter(t => t.completed_yesterday && t.id)
        .map(t => t.id!);
      
      const allToDelete = [...tasksToDelete, ...completedTaskIds];
      
      if (allToDelete.length > 0) {
        await supabase.from("developer_checkin_tasks").delete().in("id", allToDelete);
      }

      // Save only active (non-completed) tasks
      const activeTasks = tasks.filter(t => !t.completed_yesterday);
      
      for (let i = 0; i < activeTasks.length; i++) {
        const task = activeTasks[i];
        if (!task.title.trim()) continue;

        if (task.is_new || !task.id) {
          await supabase.from("developer_checkin_tasks").insert({
            user_id: memberId,
            client_id: clientId,
            title: task.title,
            description: task.description || null,
            sort_order: i,
            start_time: task.start_time || null,
            end_time: task.end_time || null,
          } as unknown as Database["public"]["Tables"]["developer_checkin_tasks"]["Insert"]);
        } else {
          await supabase
            .from("developer_checkin_tasks")
            .update({
              title: task.title,
              description: task.description || null,
              sort_order: i,
              start_time: task.start_time || null,
              end_time: task.end_time || null,
            } as unknown as Database["public"]["Tables"]["developer_checkin_tasks"]["Update"])
            .eq("id", task.id);
        }
      }

      setTasksToDelete([]);
      setCompletedYesterdayIds(new Set());

      // Sincroniza o modelo com o check-in ABERTO de hoje (se houver) e avisa o dono.
      // Falhas aqui não quebram o salvar das tarefas.
      try {
        const { data: tzRow } = await supabase
          .from("daily_checkin_settings")
          .select("timezone")
          .eq("user_id", memberId)
          .eq("client_id", clientId)
          .maybeSingle();
        const result = await syncTemplateToOpenDevLog(memberId, clientId, tzRow?.timezone ?? null);
        if (result) {
          await insertCheckinEditedNotification({
            ownerId: memberId,
            editorId: user?.id,
            editorName: profile?.full_name || profile?.email || "O gestor",
            logId: result.logId,
            logDate: result.logDate,
            changes: devTaskChanges(result.before, result.after),
          });
        }
      } catch (syncErr) {
        console.error("Falha ao sincronizar tarefas com o check-in aberto do dia:", syncErr);
      }

      toast.success("Tarefas salvas!");
      await loadAll();
    } catch (error) {
      console.error("Error saving tasks:", error);
      toast.error("Erro ao salvar tarefas");
    } finally {
      setIsSaving(false);
    }
  };

  const activeTasks = tasks.filter(t => !t.completed_yesterday);
  const completedTasks = tasks.filter(t => t.completed_yesterday);
  const hasCompletedTasks = completedTasks.length > 0;

  return (
    <div className="space-y-4">
      {previousTasks.length > 0 && (
        <PreviousDayTasks
          previousTasks={previousTasks}
          onReAdd={(title) => handleAdd(title)}
        />
      )}

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium flex items-center gap-2">
          <ListChecks className="h-4 w-4" />
          Tarefas do Check-in
        </h3>
        <Button variant="outline" size="sm" onClick={() => handleAdd()}>
          <Plus className="h-4 w-4 mr-1" />
          Adicionar
        </Button>
      </div>

      {activeTasks.length === 0 && completedTasks.length === 0 ? (
        <div className="text-sm text-muted-foreground text-center py-3 border border-dashed rounded-lg">
          Nenhuma tarefa configurada
        </div>
      ) : (
        <>
          {/* Active tasks - sortable */}
          {activeTasks.length > 0 && (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext
                items={activeTasks.map((t, i) => t.id || `new-${i}`)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {activeTasks.map((task, index) => (
                    <SortableTaskItem
                      key={task.id || `new-${index}`}
                      task={task}
                      index={tasks.indexOf(task)}
                      onUpdate={handleUpdate}
                      onRemove={handleRemove}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {/* Completed yesterday tasks - struck through */}
          {hasCompletedTasks && (
            <div className="space-y-2 pt-2 border-t border-dashed">
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Check className="h-3 w-3" />
                Concluídas no checkout anterior (serão removidas ao salvar)
              </p>
              {completedTasks.map((task, index) => (
                <SortableTaskItem
                  key={task.id || `completed-${index}`}
                  task={task}
                  index={tasks.indexOf(task)}
                  onUpdate={handleUpdate}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          )}
        </>
      )}

      <Button onClick={handleSave} disabled={isSaving} size="sm">
        {isSaving ? "Salvando..." : "Salvar Tarefas"}
      </Button>
    </div>
  );
}
