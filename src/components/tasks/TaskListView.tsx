import { useState } from 'react';
import { Task, Deal } from '@/hooks/useTasks';
import { TaskCard } from './TaskCard';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle2, Plus, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

interface Client {
  id: string;
  name: string;
}

interface TaskListViewProps {
  tasks: Task[];
  clients: Client[];
  deals: Deal[];
  clientFilter: string;
  onToggleStatus: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onDuplicate?: (task: Task) => void;
  onClick: (task: Task) => void;
  onQuickAdd: (title: string) => Promise<unknown>;
  searchQuery: string;
  showEmptyState?: boolean;
  onOpenCreateDialog?: () => void;
  selectedIds?: Set<string>;
  onSelect?: (id: string) => void;
}

export function TaskListView({
  tasks,
  clients,
  deals,
  clientFilter,
  onToggleStatus,
  onEdit,
  onDelete,
  onDuplicate,
  onClick,
  onQuickAdd,
  searchQuery,
  showEmptyState = true,
  onOpenCreateDialog,
  selectedIds,
  onSelect,
}: TaskListViewProps) {
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);

  const getClientName = (clientId: string) => {
    return clients.find(c => c.id === clientId)?.name || 'Unknown';
  };

  const getDealTitle = (dealId: string | null) => {
    if (!dealId) return null;
    const deal = deals.find(d => d.pipedrive_id === dealId);
    return deal?.title || deal?.organization_name || null;
  };

  const isTaskCompleted = (task: Task) => {
    const status = task.status.toLowerCase().replace(/ /g, '_');
    return status === 'completed' || status === 'done';
  };

  const pendingTasks = tasks.filter(task => !isTaskCompleted(task));
  const completedTasks = tasks.filter(task => isTaskCompleted(task));

  if (tasks.length === 0 && showEmptyState) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
            <CheckCircle2 className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold mb-1 text-foreground">No tasks found</h3>
          <p className="text-muted-foreground text-sm mb-4">
            {searchQuery ? 'Try a different search' : 'Create a task to get started'}
          </p>
          {!searchQuery && onOpenCreateDialog && (
            <Button onClick={onOpenCreateDialog}>
              <Plus className="h-4 w-4 mr-2" />
              Create Task
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        {/* Pending Tasks */}
        <div className="divide-y divide-border">
          {pendingTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              clientName={getClientName(task.client_id)}
              dealTitle={getDealTitle(task.pipedrive_deal_id)}
              onToggleStatus={() => onToggleStatus(task)}
              onEdit={() => onEdit(task)}
              onDelete={() => onDelete(task)}
              onDuplicate={onDuplicate ? () => onDuplicate(task) : undefined}
              onClick={() => onClick(task)}
              showClient={clientFilter === 'all'}
              selected={selectedIds?.has(task.id)}
              onSelect={onSelect}
            />
          ))}
        </div>

        {/* Completed Tasks Collapsible */}
        {completedTasks.length > 0 && (
          <Collapsible open={isCompletedOpen} onOpenChange={setIsCompletedOpen}>
            <CollapsibleTrigger asChild>
              <button className="w-full flex items-center gap-2 p-3 text-sm text-muted-foreground hover:bg-muted/50 transition-colors border-t border-border">
                {isCompletedOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <CheckCircle2 className="h-4 w-4 text-primary" />
                <span>{completedTasks.length} completed task{completedTasks.length !== 1 ? 's' : ''}</span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="divide-y divide-border">
                {completedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    clientName={getClientName(task.client_id)}
                    dealTitle={getDealTitle(task.pipedrive_deal_id)}
                    onToggleStatus={() => onToggleStatus(task)}
                    onEdit={() => onEdit(task)}
                    onDelete={() => onDelete(task)}
                    onDuplicate={onDuplicate ? () => onDuplicate(task) : undefined}
                    onClick={() => onClick(task)}
                    showClient={clientFilter === 'all'}
                    selected={selectedIds?.has(task.id)}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
    </Card>
  );
}
