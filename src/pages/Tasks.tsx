import { useState } from 'react';
import { useClient } from '@/contexts/ClientContext';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Plus,
  Calendar,
  Loader2,
  Search,
  Flag,
  CalendarDays,
  Inbox,
  CheckSquare,
  AlertTriangle,
  X,
  Repeat,
  ArrowUpDown,
  MousePointerClick,
} from 'lucide-react';
import { isToday, isPast } from 'date-fns';

import { useTasks, Task } from '@/hooks/useTasks';
import { toast } from 'sonner';
import { useBookableUsers } from '@/hooks/useBookableUsers';
import { useAuth } from '@/contexts/AuthContext';
import { ViewToggle, TaskViewMode } from '@/components/tasks/ViewToggle';
import { TaskListView } from '@/components/tasks/TaskListView';
import { TaskKanbanView } from '@/components/tasks/TaskKanbanView';
import { TaskTableView } from '@/components/tasks/TaskTableView';
import { TaskDetailSheet } from '@/components/tasks/TaskDetailSheet';
import { DealSearchCombobox } from '@/components/common/DealSearchCombobox';
import { BulkEditBar } from '@/components/tasks/BulkEditBar';
import { RECURRENCE_OPTIONS, RecurrencePattern } from '@/lib/recurrence';

type FilterView = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed';

export default function Tasks() {
  const { user } = useAuth();
  const { clients } = useClient();
  const { bookableUsers } = useBookableUsers();
  const {
    tasks,
    statuses,
    deals,
    isLoading,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskStatus,
    fetchStatuses,
  } = useTasks();

  // Refetch statuses when updated
  const handleStatusUpdate = () => {
    fetchStatuses();
  };

  const [viewMode, setViewMode] = useState<TaskViewMode>('list');
  const [activeView, setActiveView] = useState<FilterView>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [responsibleFilter, setResponsibleFilter] = useState<string>('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [selectedClientForTask, setSelectedClientForTask] = useState<string>('');
  const [sortBy, setSortBy] = useState<'default' | 'priority_high' | 'priority_low' | 'due_date_asc' | 'due_date_desc' | 'created_at_asc' | 'created_at_desc' | 'completed_at_asc' | 'completed_at_desc'>('default');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const handleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkApply = async (updates: Record<string, any>) => {
    const ids = Array.from(selectedIds);
    let successCount = 0;
    for (const id of ids) {
      const ok = await updateTask(id, updates);
      if (ok) successCount++;
    }
    setSelectedIds(new Set());
    if (successCount > 0) {
      toast.success(`${successCount} task${successCount > 1 ? 's' : ''} updated`);
    }
  };

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('medium');
  const [linkedDealId, setLinkedDealId] = useState<string>('');
  const [responsibleId, setResponsibleId] = useState<string>('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrencePattern, setRecurrencePattern] = useState<RecurrencePattern>('weekly');
  const [recurrenceDay, setRecurrenceDay] = useState<number>(15);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setDueDate('');
    setPriority('medium');
    setLinkedDealId('');
    setResponsibleId(user?.id || '');
    setEditingTask(null);
    setSelectedClientForTask(clients.length > 0 ? clients[0].id : '');
    setIsRecurring(false);
    setRecurrencePattern('weekly');
    setRecurrenceDay(15);
  };

  const openEditDialog = (task: Task) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description || '');
    setDueDate(task.due_date || '');
    setPriority(task.priority);
    setLinkedDealId(task.pipedrive_deal_id || '');
    setResponsibleId(task.assigned_to);
    setSelectedClientForTask(task.client_id);
    setIsRecurring(task.is_recurring || false);
    setRecurrencePattern(task.recurrence_pattern || 'weekly');
    setRecurrenceDay(task.recurrence_day || 15);
    setIsDialogOpen(true);
  };

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !selectedClientForTask) return;

    setIsSubmitting(true);
    try {
      const taskData: Partial<Task> = {
        title: title.trim(),
        description: description.trim() || null,
        due_date: dueDate || null,
        priority,
        pipedrive_deal_id: linkedDealId || null,
        client_id: selectedClientForTask,
        assigned_to: responsibleId || undefined,
        is_recurring: isRecurring,
        recurrence_pattern: isRecurring ? recurrencePattern : null,
        recurrence_day: isRecurring && recurrencePattern === 'specific_day' ? recurrenceDay : null,
      };

      if (editingTask) {
        await updateTask(editingTask.id, taskData);
      } else {
        await createTask(taskData);
      }

      resetForm();
      setIsDialogOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!deletingTask) return;
    await deleteTask(deletingTask.id);
    setDeletingTask(null);
  };

  const handleDuplicateTask = async (task: Task) => {
    await createTask({
      title: `${task.title} (copy)`,
      description: task.description,
      due_date: task.due_date,
      priority: task.priority,
      pipedrive_deal_id: task.pipedrive_deal_id,
      client_id: task.client_id,
      assigned_to: task.assigned_to,
      is_recurring: task.is_recurring,
      recurrence_pattern: task.recurrence_pattern,
      recurrence_day: task.recurrence_day,
    });
  };

  const handleQuickAdd = async (taskTitle: string, status?: string) => {
    const defaultClient = clients.length > 0 ? clients[0].id : '';
    if (!defaultClient) return null;

    return createTask({
      title: taskTitle,
      client_id: defaultClient,
      status: status || 'pending',
      priority: 'medium',
    });
  };

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    return updateTask(taskId, { status: newStatus });
  };

  // Filter tasks
  const filteredTasks = tasks.filter(task => {
    if (clientFilter !== 'all' && task.client_id !== clientFilter) return false;
    if (responsibleFilter !== 'all' && task.assigned_to !== responsibleFilter) return false;
    if (searchQuery && !task.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;

    switch (activeView) {
      case 'today':
        return task.status !== 'completed' && task.due_date && isToday(new Date(task.due_date));
      case 'upcoming':
        return task.status !== 'completed' && task.due_date && 
          !isPast(new Date(task.due_date)) && !isToday(new Date(task.due_date));
      case 'overdue':
        return task.status !== 'completed' && task.due_date && 
          isPast(new Date(task.due_date)) && !isToday(new Date(task.due_date));
      case 'completed':
        return task.status === 'completed';
      default:
        return true;
    }
  });

  // Sort tasks
  const priorityWeight: Record<string, number> = { critical: 4, urgent: 4, high: 3, medium: 2, low: 1 };
  const sortedTasks = [...filteredTasks].sort((a, b) => {
    switch (sortBy) {
      case 'priority_high':
        return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      case 'priority_low':
        return (priorityWeight[a.priority] || 0) - (priorityWeight[b.priority] || 0);
      case 'due_date_asc':
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
      case 'due_date_desc':
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return new Date(b.due_date).getTime() - new Date(a.due_date).getTime();
      case 'created_at_asc':
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      case 'created_at_desc':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case 'completed_at_asc':
        if (!a.completed_at) return 1;
        if (!b.completed_at) return -1;
        return new Date(a.completed_at).getTime() - new Date(b.completed_at).getTime();
      case 'completed_at_desc':
        if (!a.completed_at) return 1;
        if (!b.completed_at) return -1;
        return new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime();
      default:
        return 0;
    }
  });

  // Stats
  const todayCount = tasks.filter(t => t.status !== 'completed' && t.due_date && isToday(new Date(t.due_date))).length;
  const overdueCount = tasks.filter(t => t.status !== 'completed' && t.due_date && isPast(new Date(t.due_date)) && !isToday(new Date(t.due_date))).length;
  const upcomingCount = tasks.filter(t => t.status !== 'completed' && t.due_date && !isPast(new Date(t.due_date)) && !isToday(new Date(t.due_date))).length;
  const completedCount = tasks.filter(t => t.status === 'completed').length;
  const allPendingCount = tasks.filter(t => t.status === 'pending').length;

  const getClientName = (clientId: string) => clients.find(c => c.id === clientId)?.name || 'Unknown';

  const filterButtons = [
    { id: 'all' as FilterView, label: 'All', icon: Inbox, count: allPendingCount },
    { id: 'today' as FilterView, label: 'Today', icon: CalendarDays, count: todayCount },
    { id: 'upcoming' as FilterView, label: 'Upcoming', icon: Calendar, count: upcomingCount },
    { id: 'overdue' as FilterView, label: 'Overdue', icon: AlertTriangle, count: overdueCount, alert: overdueCount > 0 },
    { id: 'completed' as FilterView, label: 'Done', icon: CheckSquare, count: completedCount },
  ];

  return (
    <AppLayout>
      <div className="space-y-6 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Tasks</h1>
            <p className="text-muted-foreground mt-1">
              {clientFilter !== 'all' ? getClientName(clientFilter) : 'All clients'} • {sortedTasks.length} tasks
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ViewToggle activeView={viewMode} onViewChange={setViewMode} />
            <Button
              variant={isSelectMode ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => {
                setIsSelectMode(!isSelectMode);
                if (isSelectMode) setSelectedIds(new Set());
              }}
            >
              <MousePointerClick className="h-4 w-4 mr-2" />
              {isSelectMode ? 'Cancel' : 'Select'}
            </Button>
            <Button onClick={() => { resetForm(); setIsDialogOpen(true); }}>
              <Plus className="h-4 w-4 mr-2" />
              New Task
            </Button>
          </div>
        </div>

        {/* Status Tabs */}
        <div className="flex items-center gap-1 flex-wrap">
          {filterButtons.map((btn) => (
            <Button
              key={btn.id}
              variant={activeView === btn.id ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setActiveView(btn.id)}
              className={`gap-1.5 rounded-full px-4 ${btn.alert && activeView !== btn.id ? 'text-destructive' : ''}`}
            >
              <btn.icon className="h-4 w-4" />
              {btn.label}
              {btn.count > 0 && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeView === btn.id ? 'bg-primary-foreground/20' : btn.alert ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'}`}>
                  {btn.count}
                </span>
              )}
            </Button>
          ))}
        </div>

        {/* Filters Row */}
        <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-9 text-sm text-foreground"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Select value={clientFilter} onValueChange={setClientFilter}>
              <SelectTrigger className="w-[150px] h-9 text-sm text-foreground">
                <SelectValue placeholder="Client" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Clients</SelectItem>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={responsibleFilter} onValueChange={setResponsibleFilter}>
              <SelectTrigger className="w-[150px] h-9 text-sm text-foreground">
                <SelectValue placeholder="Responsible" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Responsibles</SelectItem>
                {[...bookableUsers]
                  .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email))
                  .map((rep) => (
                    <SelectItem key={rep.id} value={rep.id}>
                      {rep.full_name || rep.email}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="w-[180px] h-9 text-sm text-foreground">
                <ArrowUpDown className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                <SelectValue placeholder="Sort by..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default</SelectItem>
                <SelectItem value="priority_high">Priority: High → Low</SelectItem>
                <SelectItem value="priority_low">Priority: Low → High</SelectItem>
                <SelectItem value="due_date_asc">Due Date: Nearest</SelectItem>
                <SelectItem value="due_date_desc">Due Date: Farthest</SelectItem>
                <SelectItem value="created_at_desc">Created: Newest</SelectItem>
                <SelectItem value="created_at_asc">Created: Oldest</SelectItem>
                <SelectItem value="completed_at_desc">Done: Newest</SelectItem>
                <SelectItem value="completed_at_asc">Done: Oldest</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Progress Bar */}
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Progress</span>
              <span className="text-sm text-muted-foreground">{completedCount} of {tasks.length} completed</span>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-green-500 transition-all duration-300" style={{ width: `${tasks.length > 0 ? (completedCount / tasks.length) * 100 : 0}%` }} />
            </div>
          </CardContent>
        </Card>

        {/* Task Views */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : viewMode === 'kanban' ? (
          <TaskKanbanView
            tasks={sortedTasks}
            statuses={statuses}
            clients={clients}
            deals={deals}
            onToggleStatus={toggleTaskStatus}
            onEdit={openEditDialog}
            onDelete={setDeletingTask}
            onClick={setSelectedTask}
            onOpenCreateDialog={() => { resetForm(); setIsDialogOpen(true); }}
            onQuickAdd={handleQuickAdd}
            onStatusChange={handleStatusChange}
            onStatusUpdate={handleStatusUpdate}
            selectedIds={isSelectMode ? selectedIds : undefined}
            onSelect={isSelectMode ? handleSelect : undefined}
          />
        ) : viewMode === 'table' ? (
          <TaskTableView
            tasks={sortedTasks}
            clients={clients}
            deals={deals}
            onToggleStatus={toggleTaskStatus}
            onEdit={openEditDialog}
            onDelete={setDeletingTask}
            onClick={setSelectedTask}
            selectedIds={isSelectMode ? selectedIds : undefined}
            onSelect={isSelectMode ? handleSelect : undefined}
          />
        ) : (
          <TaskListView
            tasks={sortedTasks}
            clients={clients}
            deals={deals}
            clientFilter={clientFilter}
            onToggleStatus={toggleTaskStatus}
            onEdit={openEditDialog}
            onDelete={setDeletingTask}
            onDuplicate={handleDuplicateTask}
            onClick={setSelectedTask}
            onQuickAdd={handleQuickAdd}
            searchQuery={searchQuery}
            onOpenCreateDialog={() => { resetForm(); setIsDialogOpen(true); }}
            selectedIds={isSelectMode ? selectedIds : undefined}
            onSelect={isSelectMode ? handleSelect : undefined}
          />
        )}
      </div>

      {/* Bulk Edit Bar */}
      <BulkEditBar
        selectedCount={selectedIds.size}
        clients={clients}
        salesReps={bookableUsers}
        onApply={handleBulkApply}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editingTask ? 'Edit Task' : 'Create New Task'}</DialogTitle>
            <DialogDescription>{editingTask ? 'Update task details' : 'Add a new task to your list'}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitTask} className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="task_client">Client</Label>
              <Select value={selectedClientForTask} onValueChange={setSelectedClientForTask}>
                <SelectTrigger><SelectValue placeholder="Select a client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((client) => (
                    <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="responsible">Responsible</Label>
              <Select value={responsibleId} onValueChange={setResponsibleId}>
                <SelectTrigger><SelectValue placeholder="Select a team member" /></SelectTrigger>
                <SelectContent>
                  {[...bookableUsers]
                    .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email))
                    .map((rep) => (
                      <SelectItem key={rep.id} value={rep.id}>
                        {rep.full_name || rep.email}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="title">Title</Label>
              <Input id="title" placeholder="What needs to be done?" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea id="description" placeholder="Add more details..." value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="due_date">Due Date</Label>
                <Input id="due_date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Priority</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-blue-500" />Low</span></SelectItem>
                    <SelectItem value="medium"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-yellow-500" />Medium</span></SelectItem>
                    <SelectItem value="high"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-orange-500" />High</span></SelectItem>
                    <SelectItem value="urgent"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-red-500" />Urgent</span></SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Recurrence Section */}
            <div className="space-y-3 p-3 rounded-lg border border-border bg-muted/30">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="is_recurring"
                  checked={isRecurring}
                  onCheckedChange={(checked) => setIsRecurring(!!checked)}
                />
                <Label htmlFor="is_recurring" className="flex items-center gap-2 cursor-pointer font-medium">
                  <Repeat className="h-4 w-4" />
                  Tarefa Recorrente
                </Label>
              </div>
              
              {isRecurring && (
                <div className="space-y-3 pl-6">
                  <div className="space-y-2">
                    <Label htmlFor="recurrence_pattern">Padrão de Recorrência</Label>
                    <Select value={recurrencePattern} onValueChange={(v) => setRecurrencePattern(v as RecurrencePattern)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione o padrão" />
                      </SelectTrigger>
                      <SelectContent>
                        {RECURRENCE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  {recurrencePattern === 'specific_day' && (
                    <div className="space-y-2">
                      <Label htmlFor="recurrence_day">Dia do Mês</Label>
                      <Input
                        id="recurrence_day"
                        type="number"
                        min={1}
                        max={31}
                        value={recurrenceDay}
                        onChange={(e) => setRecurrenceDay(parseInt(e.target.value) || 1)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="linked_deal">Link to Deal</Label>
              <DealSearchCombobox
                value={linkedDealId}
                onValueChange={setLinkedDealId}
                clientId={selectedClientForTask}
              />
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editingTask ? 'Update' : 'Create'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingTask} onOpenChange={() => setDeletingTask(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete "{deletingTask?.title}"? This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTask} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Task Detail Sheet */}
      <TaskDetailSheet
        task={selectedTask}
        clients={clients}
        deals={deals}
        open={!!selectedTask}
        onClose={() => setSelectedTask(null)}
        onUpdate={updateTask}
        onDelete={deleteTask}
      />
    </AppLayout>
  );
}
