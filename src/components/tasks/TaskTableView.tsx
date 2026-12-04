import { useState } from 'react';
import { Task, Deal } from '@/hooks/useTasks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { 
  ArrowUpDown, 
  Calendar, 
  Flag, 
  Link2, 
  MoreHorizontal, 
  Pencil, 
  Trash2,
  ChevronUp,
  ChevronDown,
  Target,
} from 'lucide-react';
import { format, isToday, isPast, isTomorrow } from 'date-fns';
import { cn } from '@/lib/utils';

interface Client {
  id: string;
  name: string;
}

interface TaskTableViewProps {
  tasks: Task[];
  clients: Client[];
  deals: Deal[];
  onToggleStatus: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onClick: (task: Task) => void;
  selectedIds?: Set<string>;
  onSelect?: (id: string) => void;
}

type SortField = 'title' | 'status' | 'priority' | 'due_date' | 'client';
type SortDirection = 'asc' | 'desc';

const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
const statusOrder = { pending: 0, in_progress: 1, waiting_on: 2, review: 3, completed: 4 };

export function TaskTableView({
  tasks,
  clients,
  deals,
  onToggleStatus,
  onEdit,
  onDelete,
  onClick,
  selectedIds,
  onSelect,
}: TaskTableViewProps) {
  const [sortField, setSortField] = useState<SortField>('due_date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const getClientName = (clientId: string) => {
    return clients.find(c => c.id === clientId)?.name || 'Unknown';
  };

  const getDealTitle = (dealId: string | null) => {
    if (!dealId) return null;
    const deal = deals.find(d => d.pipedrive_id === dealId);
    return deal?.title || deal?.organization_name || null;
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-red-500/10 text-red-500 border-red-500/20';
      case 'high': return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
      case 'medium': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
      case 'low': return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-500/10 text-green-500 border-green-500/20';
      case 'in_progress': return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
      case 'waiting_on': return 'bg-purple-500/10 text-purple-500 border-purple-500/20';
      case 'review': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const formatDueDate = (date: string | null) => {
    if (!date) return '-';
    const d = new Date(date);
    if (isToday(d)) return 'Today';
    if (isTomorrow(d)) return 'Tomorrow';
    return format(d, 'MMM d, yyyy');
  };

  const getDueDateColor = (date: string | null, status: string) => {
    if (!date || status === 'completed') return '';
    const d = new Date(date);
    if (isPast(d) && !isToday(d)) return 'text-red-500';
    if (isToday(d)) return 'text-orange-500';
    return '';
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedTasks = [...tasks].sort((a, b) => {
    let comparison = 0;

    switch (sortField) {
      case 'title':
        comparison = a.title.localeCompare(b.title);
        break;
      case 'status':
        comparison = (statusOrder[a.status as keyof typeof statusOrder] || 99) - 
                     (statusOrder[b.status as keyof typeof statusOrder] || 99);
        break;
      case 'priority':
        comparison = (priorityOrder[a.priority as keyof typeof priorityOrder] || 99) - 
                     (priorityOrder[b.priority as keyof typeof priorityOrder] || 99);
        break;
      case 'due_date':
        if (!a.due_date && !b.due_date) comparison = 0;
        else if (!a.due_date) comparison = 1;
        else if (!b.due_date) comparison = -1;
        else comparison = new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
        break;
      case 'client':
        comparison = getClientName(a.client_id).localeCompare(getClientName(b.client_id));
        break;
    }

    return sortDirection === 'asc' ? comparison : -comparison;
  });

  const SortHeader = ({ field, children }: { field: SortField; children: React.ReactNode }) => (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-3 h-8 data-[state=open]:bg-accent"
      onClick={() => handleSort(field)}
    >
      {children}
      {sortField === field ? (
        sortDirection === 'asc' ? (
          <ChevronUp className="ml-2 h-4 w-4" />
        ) : (
          <ChevronDown className="ml-2 h-4 w-4" />
        )
      ) : (
        <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
      )}
    </Button>
  );

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[40px]"></TableHead>
            <TableHead><SortHeader field="title">Task</SortHeader></TableHead>
            <TableHead><SortHeader field="status">Status</SortHeader></TableHead>
            <TableHead><SortHeader field="priority">Priority</SortHeader></TableHead>
            <TableHead><SortHeader field="due_date">Due Date</SortHeader></TableHead>
            <TableHead><SortHeader field="client">Client</SortHeader></TableHead>
            <TableHead>Deal</TableHead>
            <TableHead className="w-[40px]"></TableHead>
            {onSelect && <TableHead className="w-[40px]"></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedTasks.map((task) => (
            <TableRow 
              key={task.id} 
              className={cn(
                "cursor-pointer hover:bg-muted/50",
                task.status === 'completed' && "opacity-60",
                selectedIds?.has(task.id) && "bg-primary/5"
              )}
            >
              <TableCell>
                <Checkbox
                  checked={task.status === 'completed'}
                  onCheckedChange={() => onToggleStatus(task)}
                />
              </TableCell>
              <TableCell onClick={() => onClick(task)}>
                <div className="flex items-center gap-2">
                  <span className={cn(
                    "font-medium",
                    task.status === 'completed' && "line-through text-muted-foreground"
                  )}>
                    {task.title}
                  </span>
                  {task.goal_task_id && (
                    <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20 text-xs">
                      <Target className="h-3 w-3 mr-1" />
                      Meta
                    </Badge>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={cn("text-xs capitalize", getStatusColor(task.status))}>
                  {task.status.replace('_', ' ')}
                </Badge>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={cn("text-xs capitalize", getPriorityColor(task.priority))}>
                  <Flag className="h-3 w-3 mr-1" />
                  {task.priority}
                </Badge>
              </TableCell>
              <TableCell className={getDueDateColor(task.due_date, task.status)}>
                {formatDueDate(task.due_date)}
              </TableCell>
              <TableCell>{getClientName(task.client_id)}</TableCell>
              <TableCell>
                {task.pipedrive_deal_id && getDealTitle(task.pipedrive_deal_id) ? (
                  <div className="flex items-center gap-1 text-xs text-primary">
                    <Link2 className="h-3 w-3" />
                    <span className="max-w-[100px] truncate">
                      {getDealTitle(task.pipedrive_deal_id)}
                    </span>
                  </div>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-popover">
                    <DropdownMenuItem onClick={() => onEdit(task)}>
                      <Pencil className="h-4 w-4 mr-2" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onDelete(task)}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
              {onSelect && (
                <TableCell>
                  <Checkbox
                    checked={selectedIds?.has(task.id) ?? false}
                    onCheckedChange={() => onSelect(task.id)}
                  />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
