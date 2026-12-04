import { Task, Deal } from '@/hooks/useTasks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Flag,
  Link2,
  MoreHorizontal,
  Pencil,
  Trash2,
  MessageSquare,
  CheckSquare,
  Target,
  Repeat,
  Copy,
} from 'lucide-react';
import { format, isToday, isPast, isTomorrow } from 'date-fns';
import { cn } from '@/lib/utils';
import { getRecurrenceLabel } from '@/lib/recurrence';

interface TaskCardProps {
  task: Task;
  clientName?: string;
  dealTitle?: string | null;
  subtaskCount?: { completed: number; total: number };
  commentCount?: number;
  onToggleStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate?: () => void;
  onClick?: () => void;
  showClient?: boolean;
  compact?: boolean;
  selected?: boolean;
  onSelect?: (id: string) => void;
}

export function TaskCard({
  task,
  clientName,
  dealTitle,
  subtaskCount,
  commentCount = 0,
  onToggleStatus,
  onEdit,
  onDelete,
  onDuplicate,
  onClick,
  showClient = true,
  compact = false,
  selected = false,
  onSelect,
}: TaskCardProps) {
  const isCompleted = task.status === 'completed';

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'text-red-500';
      case 'high': return 'text-orange-500';
      case 'medium': return 'text-yellow-500';
      case 'low': return 'text-blue-500';
      default: return 'text-muted-foreground';
    }
  };

  const getPriorityBg = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-red-500/10 text-red-500 border-red-500/20';
      case 'high': return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
      case 'medium': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
      case 'low': return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const formatDueDate = (date: string | null) => {
    if (!date) return null;
    const d = new Date(date);
    if (isToday(d)) return 'Today';
    if (isTomorrow(d)) return 'Tomorrow';
    return format(d, 'MMM d');
  };

  const getDueDateColor = (date: string | null) => {
    if (!date || isCompleted) return 'text-muted-foreground';
    const d = new Date(date);
    if (isPast(d) && !isToday(d)) return 'text-red-500';
    if (isToday(d)) return 'text-orange-500';
    return 'text-muted-foreground';
  };

  if (compact) {
    return (
      <div
        className={cn(
          "group p-3 rounded-lg border bg-card hover:shadow-md transition-all cursor-pointer",
          isCompleted && "opacity-60",
          selected && "ring-2 ring-primary bg-primary/5"
        )}
        onClick={onClick}
      >
        <div className="flex items-start gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); onToggleStatus(); }}
            className="flex-shrink-0 mt-0.5"
          >
            {isCompleted ? (
              <CheckCircle2 className="h-4 w-4 text-green-500" />
            ) : (
              <Circle className="h-4 w-4 text-muted-foreground hover:text-primary transition-colors" />
            )}
          </button>
          <div className="flex-1 min-w-0">
            <p className={cn(
              "text-sm font-medium line-clamp-2",
              isCompleted ? "line-through text-muted-foreground" : "text-card-foreground"
            )}>
              {task.title}
            </p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {task.due_date && (
                <span className={cn("text-xs flex items-center gap-1", getDueDateColor(task.due_date))}>
                  <Calendar className="h-3 w-3" />
                  {formatDueDate(task.due_date)}
                </span>
              )}
              {subtaskCount && subtaskCount.total > 0 && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckSquare className="h-3 w-3" />
                  {subtaskCount.completed}/{subtaskCount.total}
                </span>
              )}
              {commentCount > 0 && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" />
                  {commentCount}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Flag className={cn("h-3 w-3", getPriorityColor(task.priority))} />
            {onSelect && (
              <Checkbox
                checked={selected}
                onCheckedChange={() => onSelect(task.id)}
                onClick={(e) => e.stopPropagation()}
                className="ml-1"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group flex items-center gap-4 px-4 py-3 hover:bg-muted/30 transition-colors",
        isCompleted && "opacity-60",
        selected && "bg-primary/5"
      )}
    >
      {/* Status toggle */}
      <button onClick={onToggleStatus} className="flex-shrink-0">
        {isCompleted ? (
          <CheckCircle2 className="h-5 w-5 text-green-500" />
        ) : (
          <Circle className="h-5 w-5 text-muted-foreground hover:text-primary transition-colors" />
        )}
      </button>

      {/* Priority Flag */}
      <Flag className={cn("h-4 w-4 flex-shrink-0", getPriorityColor(task.priority))} />

      {/* Content */}
      <div 
        className="flex-1 min-w-0 cursor-pointer" 
        onClick={onClick}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className={cn("font-medium", isCompleted ? "line-through text-muted-foreground" : "text-foreground")}>
            {task.title}
          </span>
          {task.is_recurring && (
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs">
              <Repeat className="h-3 w-3 mr-1" />
              {getRecurrenceLabel(task.recurrence_pattern)}
            </Badge>
          )}
          {task.goal_task_id && (
            <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20 text-xs">
              <Target className="h-3 w-3 mr-1" />
              Meta
            </Badge>
          )}
          {showClient && clientName && (
            <Badge variant="outline" className="text-xs font-normal">
              {clientName}
            </Badge>
          )}
          {subtaskCount && subtaskCount.total > 0 && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <CheckSquare className="h-3 w-3" />
              {subtaskCount.completed}/{subtaskCount.total}
            </span>
          )}
        </div>
        {task.description && (
          <p className="text-sm text-muted-foreground line-clamp-1 mt-0.5">
            {task.description}
          </p>
        )}
      </div>

      {/* Deal Link */}
      {dealTitle && (
        <div className="hidden sm:flex items-center gap-1 text-xs text-primary bg-primary/10 px-2 py-1 rounded">
          <Link2 className="h-3 w-3" />
          <span className="max-w-[100px] truncate">{dealTitle}</span>
        </div>
      )}

      {/* Due Date */}
      {task.due_date && (
        <div className={cn("hidden sm:flex items-center gap-1 text-sm", getDueDateColor(task.due_date))}>
          <Calendar className="h-3.5 w-3.5" />
          <span>{formatDueDate(task.due_date)}</span>
        </div>
      )}

      {/* Created At */}
      <div className="hidden sm:flex items-center gap-1 text-xs text-muted-foreground whitespace-nowrap">
        <span>{format(new Date(task.created_at), 'MMM d')}</span>
      </div>

      {/* Done At */}
      {isCompleted && task.completed_at && (
        <div className="hidden sm:flex items-center gap-1 text-xs text-green-500 whitespace-nowrap">
          <CheckCircle2 className="h-3 w-3" />
          <span>{format(new Date(task.completed_at), 'MMM d')}</span>
        </div>
      )}

      {/* Priority Badge */}
      <Badge variant="outline" className={cn("hidden sm:inline-flex text-xs", getPriorityBg(task.priority))}>
        {task.priority}
      </Badge>

      {/* Comments indicator */}
      {commentCount > 0 && (
        <span className="hidden sm:flex items-center gap-1 text-xs text-muted-foreground">
          <MessageSquare className="h-3.5 w-3.5" />
          {commentCount}
        </span>
      )}

      {/* Selection Checkbox (right side) */}
      {onSelect && (
        <Checkbox
          checked={selected}
          onCheckedChange={() => onSelect(task.id)}
          className="flex-shrink-0"
        />
      )}

      {/* Actions */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="bg-popover">
          <DropdownMenuItem onClick={onEdit}>
            <Pencil className="h-4 w-4 mr-2" />
            Edit
          </DropdownMenuItem>
          {onDuplicate && (
            <DropdownMenuItem onClick={onDuplicate}>
              <Copy className="h-4 w-4 mr-2" />
              Duplicate
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={onDelete}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
