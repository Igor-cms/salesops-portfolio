import { useState } from 'react';
import { Task, Deal, TaskStatus } from '@/hooks/useTasks';
import { TaskCard } from './TaskCard';
import { TaskQuickAdd } from './TaskQuickAdd';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Pencil, Check, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
} from '@dnd-kit/core';
import { useDroppable } from '@dnd-kit/core';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';

interface Client {
  id: string;
  name: string;
}

interface TaskKanbanViewProps {
  tasks: Task[];
  statuses: TaskStatus[];
  clients: Client[];
  deals: Deal[];
  onToggleStatus: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onClick: (task: Task) => void;
  onOpenCreateDialog?: () => void;
  onQuickAdd: (title: string, status?: string) => Promise<unknown>;
  onStatusChange: (taskId: string, newStatus: string) => Promise<boolean>;
  onStatusUpdate?: () => void;
  selectedIds?: Set<string>;
  onSelect?: (id: string) => void;
}

// Default statuses matching old system
const DEFAULT_STATUSES = [
  { id: 'pending', name: 'To Do', color: '#6b7280' },
  { id: 'in_progress', name: 'In Progress', color: '#3b82f6' },
  { id: 'waiting_on', name: 'Waiting On', color: '#a855f7' },
  { id: 'review', name: 'Review', color: '#f59e0b' },
  { id: 'completed', name: 'Done', color: '#22c55e' },
];

const COLOR_PRESETS = [
  '#6b7280', '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#14b8a6', '#06b6d4', '#0ea5e9',
  '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
  '#ec4899', '#f43f5e',
];

function DroppableColumn({ 
  status, 
  children 
}: { 
  status: { id: string; name: string; color: string }; 
  children: React.ReactNode 
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: status.id,
  });

  return (
    <div
      ref={setNodeRef}
      className={`flex-shrink-0 w-[300px] bg-muted/30 rounded-lg flex flex-col max-h-full transition-colors ${
        isOver ? 'bg-muted/50 ring-2 ring-primary/20' : ''
      }`}
    >
      {children}
    </div>
  );
}

function DraggableTask({
  task,
  children,
}: {
  task: Task;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes}>
      {children}
    </div>
  );
}

interface StatusHeaderProps {
  status: { id: string; name: string; color: string; dbId?: string };
  taskCount: number;
  onUpdate: (id: string, name: string, color: string) => Promise<void>;
}

function StatusHeader({ status, taskCount, onUpdate }: StatusHeaderProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(status.name);
  const [editColor, setEditColor] = useState(status.color);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (!status.dbId || !editName.trim()) return;
    setIsSaving(true);
    await onUpdate(status.dbId, editName.trim(), editColor);
    setIsSaving(false);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditName(status.name);
    setEditColor(status.color);
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="p-3 border-b border-border sticky top-0 bg-muted/30 rounded-t-lg">
        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <button
                className="w-5 h-5 rounded-full border-2 border-white shadow-sm flex-shrink-0 cursor-pointer hover:scale-110 transition-transform"
                style={{ backgroundColor: editColor }}
              />
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" align="start">
              <div className="grid grid-cols-6 gap-1">
                {COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    className={`w-6 h-6 rounded-full border-2 transition-all ${
                      editColor === color ? 'border-foreground scale-110' : 'border-transparent hover:scale-110'
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => setEditColor(color)}
                  />
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <Input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            className="h-7 text-sm font-medium flex-1"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') handleCancel();
            }}
          />
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            onClick={handleSave}
            disabled={isSaving}
          >
            <Check className="h-3.5 w-3.5 text-green-500" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            onClick={handleCancel}
          >
            <X className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 border-b border-border sticky top-0 bg-muted/30 rounded-t-lg group">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div 
            className="w-3 h-3 rounded-full flex-shrink-0" 
            style={{ backgroundColor: status.color }}
          />
          <span className="font-semibold text-sm text-foreground truncate">
            {status.name}
          </span>
          {status.dbId && (
            <Button
              size="icon"
              variant="ghost"
              className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={() => setIsEditing(true)}
            >
              <Pencil className="h-3 w-3 text-muted-foreground" />
            </Button>
          )}
        </div>
        <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full flex-shrink-0">
          {taskCount}
        </span>
      </div>
    </div>
  );
}

export function TaskKanbanView({
  tasks,
  statuses,
  clients,
  deals,
  onToggleStatus,
  onEdit,
  onDelete,
  onClick,
  onOpenCreateDialog,
  onQuickAdd,
  onStatusChange,
  onStatusUpdate,
  selectedIds,
  onSelect,
}: TaskKanbanViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const { toast } = useToast();
  
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // Use database statuses if available, otherwise fall back to defaults
  const displayStatuses = statuses.length > 0 
    ? statuses.map(s => ({ 
        id: s.name.toLowerCase().replace(/ /g, '_'), 
        name: s.name, 
        color: s.color,
        dbId: s.id,
      }))
    : DEFAULT_STATUSES.map(s => ({ ...s, dbId: undefined }));

  const handleStatusDbUpdate = async (statusId: string, name: string, color: string) => {
    try {
      const { error } = await supabase
        .from('task_statuses')
        .update({ name, color, updated_at: new Date().toISOString() })
        .eq('id', statusId);

      if (error) throw error;
      
      toast({ title: 'Status atualizado!' });
      onStatusUpdate?.();
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
            ? error.message
            : 'Falha ao atualizar status';
      toast({
        title: 'Erro',
        description: message,
        variant: 'destructive',
      });
    }
  };

  const getClientName = (clientId: string) => {
    return clients.find(c => c.id === clientId)?.name || 'Unknown';
  };

  const getDealTitle = (dealId: string | null) => {
    if (!dealId) return null;
    const deal = deals.find(d => d.pipedrive_id === dealId);
    return deal?.title || deal?.organization_name || null;
  };

  const getTasksByStatus = (statusId: string) => {
    // Map old status values to columns
    return tasks.filter(task => {
      const taskStatus = task.status.toLowerCase().replace(/ /g, '_');
      if (statusId === 'pending' && (taskStatus === 'pending' || taskStatus === 'to_do')) return true;
      if (statusId === 'to_do' && (taskStatus === 'pending' || taskStatus === 'to_do')) return true;
      if (statusId === 'in_progress' && taskStatus === 'in_progress') return true;
      if (statusId === 'waiting_on' && taskStatus === 'waiting_on') return true;
      if (statusId === 'review' && taskStatus === 'review') return true;
      if (statusId === 'completed' && (taskStatus === 'completed' || taskStatus === 'done')) return true;
      if (statusId === 'done' && (taskStatus === 'completed' || taskStatus === 'done')) return true;
      return taskStatus === statusId;
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    
    if (!over) return;

    const taskId = active.id as string;
    const newStatusId = over.id as string;
    
    // Map status id to actual status value
    let newStatus = newStatusId;
    if (newStatusId === 'pending' || newStatusId === 'to_do') newStatus = 'pending';
    else if (newStatusId === 'in_progress') newStatus = 'in_progress';
    else if (newStatusId === 'waiting_on') newStatus = 'waiting_on';
    else if (newStatusId === 'review') newStatus = 'review';
    else if (newStatusId === 'completed' || newStatusId === 'done') newStatus = 'completed';

    const task = tasks.find(t => t.id === taskId);
    if (task && task.status !== newStatus) {
      await onStatusChange(taskId, newStatus);
    }
  };

  const activeTask = activeId ? tasks.find(t => t.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <ScrollArea className="w-full">
        <div className="flex gap-4 pb-4 min-h-[500px]">
          {displayStatuses.map((status) => {
            const columnTasks = getTasksByStatus(status.id);
            return (
              <DroppableColumn key={status.id} status={status}>
                {/* Column Header */}
                <StatusHeader
                  status={status}
                  taskCount={columnTasks.length}
                  onUpdate={handleStatusDbUpdate}
                />

                {/* Quick Add for first column */}
                {(status.id === 'pending' || status.id === 'to_do') && (
                  <div className="px-2 pt-2">
                    <TaskQuickAdd 
                      onAdd={(title) => onQuickAdd(title, 'pending')} 
                      onOpenDialog={onOpenCreateDialog}
                      placeholder="Add task"
                    />
                  </div>
                )}

                {/* Tasks */}
                <div className="flex-1 p-2 space-y-2 overflow-y-auto">
                  {columnTasks.map((task) => (
                    <DraggableTask key={task.id} task={task}>
                      <TaskCard
                        task={task}
                        clientName={getClientName(task.client_id)}
                        dealTitle={getDealTitle(task.pipedrive_deal_id)}
                        onToggleStatus={() => onToggleStatus(task)}
                        onEdit={() => onEdit(task)}
                        onDelete={() => onDelete(task)}
                        onClick={() => onClick(task)}
                        showClient={true}
                        compact
                        selected={selectedIds?.has(task.id)}
                        onSelect={onSelect}
                      />
                    </DraggableTask>
                  ))}
                </div>
              </DroppableColumn>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      <DragOverlay>
        {activeTask ? (
          <div className="rotate-3 opacity-90">
            <TaskCard
              task={activeTask}
              clientName={getClientName(activeTask.client_id)}
              dealTitle={getDealTitle(activeTask.pipedrive_deal_id)}
              onToggleStatus={() => {}}
              onEdit={() => {}}
              onDelete={() => {}}
              showClient={true}
              compact
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
