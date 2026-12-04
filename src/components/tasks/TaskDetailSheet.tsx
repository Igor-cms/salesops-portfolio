import { useState, useEffect } from 'react';
import { Task, Deal, useSubtasks, useTaskComments } from '@/hooks/useTasks';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useBookableUsers } from '@/hooks/useBookableUsers';
import { DealSearchCombobox } from '@/components/common/DealSearchCombobox';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Calendar,
  CheckSquare,
  Flag,
  Link2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  User,
  X,
  Loader2,
  Repeat,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { RECURRENCE_OPTIONS, RecurrencePattern } from '@/lib/recurrence';

interface Client {
  id: string;
  name: string;
}

interface TaskDetailSheetProps {
  task: Task | null;
  clients: Client[];
  deals: Deal[];
  open: boolean;
  onClose: () => void;
  onUpdate: (taskId: string, updates: Partial<Task>) => Promise<boolean>;
  onDelete: (taskId: string) => Promise<boolean>;
}

export function TaskDetailSheet({
  task,
  clients,
  deals,
  open,
  onClose,
  onUpdate,
  onDelete,
}: TaskDetailSheetProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { bookableUsers } = useBookableUsers();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('pending');
  const [linkedDealId, setLinkedDealId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [newSubtask, setNewSubtask] = useState('');
  const [newComment, setNewComment] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrencePattern, setRecurrencePattern] = useState<RecurrencePattern>('weekly');
  const [recurrenceDay, setRecurrenceDay] = useState<number>(15);

  const { subtasks, addSubtask, toggleSubtask, deleteSubtask, completedCount, totalCount } = useSubtasks(task?.id || null);
  const { comments, addComment, deleteComment } = useTaskComments(task?.id || null);

  // Reset form when task changes
  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setDueDate(task.due_date || '');
      setPriority(task.priority);
      setStatus(task.status);
      setLinkedDealId(task.pipedrive_deal_id || '');
      setAssignedTo(task.assigned_to);
      setIsRecurring(task.is_recurring || false);
      setRecurrencePattern(task.recurrence_pattern || 'weekly');
      setRecurrenceDay(task.recurrence_day || 15);
    }
  }, [task]);

  const getClientName = (clientId: string) => {
    return clients.find(c => c.id === clientId)?.name || 'Unknown';
  };

  const getDealTitle = (dealId: string) => {
    const deal = deals.find(d => d.pipedrive_id === dealId);
    return deal?.title || deal?.organization_name || 'Unknown Deal';
  };

  const handleSave = async () => {
    if (!task) return;
    setIsSaving(true);
    try {
      const success = await onUpdate(task.id, {
        title: title.trim(),
        description: description.trim() || null,
        due_date: dueDate || null,
        priority,
        status,
        pipedrive_deal_id: linkedDealId || null,
        assigned_to: assignedTo,
        is_recurring: isRecurring,
        recurrence_pattern: isRecurring ? recurrencePattern : null,
        recurrence_day: isRecurring && recurrencePattern === 'specific_day' ? recurrenceDay : null,
      });
      if (success) {
        toast({ title: 'Task atualizada com sucesso!' });
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddSubtask = async () => {
    if (!newSubtask.trim()) return;
    await addSubtask(newSubtask.trim());
    setNewSubtask('');
  };

  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    await addComment(newComment.trim());
    setNewComment('');
  };

  const handleDelete = async () => {
    if (!task) return;
    const confirmed = window.confirm('Are you sure you want to delete this task?');
    if (confirmed) {
      await onDelete(task.id);
      onClose();
    }
  };

  if (!task) return null;

  return (
    <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="w-full sm:max-w-[540px] p-0 flex flex-col">
        <SheetHeader className="p-6 pb-0">
          <SheetTitle className="text-lg">Task Details</SheetTitle>
        </SheetHeader>

        <ScrollArea className="flex-1 p-6">
          <div className="space-y-6">
            {/* Title */}
            <div className="space-y-2">
              <Label htmlFor="detail-title">Title</Label>
              <Input
                id="detail-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="text-lg font-medium"
              />
            </div>

            {/* Client Badge */}
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <Badge variant="outline">{getClientName(task.client_id)}</Badge>
            </div>

            {/* Status & Priority */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">To Do</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="waiting_on">Waiting On</SelectItem>
                    <SelectItem value="review">Review</SelectItem>
                    <SelectItem value="completed">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">
                      <span className="flex items-center gap-2">
                        <Flag className="h-3 w-3 text-blue-500" />
                        Low
                      </span>
                    </SelectItem>
                    <SelectItem value="medium">
                      <span className="flex items-center gap-2">
                        <Flag className="h-3 w-3 text-yellow-500" />
                        Medium
                      </span>
                    </SelectItem>
                    <SelectItem value="high">
                      <span className="flex items-center gap-2">
                        <Flag className="h-3 w-3 text-orange-500" />
                        High
                      </span>
                    </SelectItem>
                    <SelectItem value="urgent">
                      <span className="flex items-center gap-2">
                        <Flag className="h-3 w-3 text-red-500" />
                        Urgent
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Due Date */}
            <div className="space-y-2">
              <Label htmlFor="detail-due-date" className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Due Date
              </Label>
              <Input
                id="detail-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            {/* Responsible */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <User className="h-4 w-4" />
                Responsible
              </Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a team member" />
                </SelectTrigger>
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

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="detail-description">Description</Label>
              <Textarea
                id="detail-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add more details..."
                rows={3}
              />
            </div>

            {/* Linked Deal */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Link2 className="h-4 w-4" />
                Linked Deal
              </Label>
              <DealSearchCombobox
                value={linkedDealId}
                onValueChange={setLinkedDealId}
                clientId={task.client_id}
              />
            </div>

            {/* Recurrence Section */}
            <div className="space-y-3 p-3 rounded-lg border border-border bg-muted/30">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="detail_is_recurring"
                  checked={isRecurring}
                  onCheckedChange={(checked) => setIsRecurring(!!checked)}
                />
                <Label htmlFor="detail_is_recurring" className="flex items-center gap-2 cursor-pointer font-medium">
                  <Repeat className="h-4 w-4" />
                  Tarefa Recorrente
                </Label>
              </div>
              
              {isRecurring && (
                <div className="space-y-3 pl-6">
                  <div className="space-y-2">
                    <Label htmlFor="detail_recurrence_pattern">Padrão de Recorrência</Label>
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
                      <Label htmlFor="detail_recurrence_day">Dia do Mês</Label>
                      <Input
                        id="detail_recurrence_day"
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

            <Separator />

            {/* Subtasks */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <CheckSquare className="h-4 w-4" />
                  Subtasks
                  {totalCount > 0 && (
                    <span className="text-xs text-muted-foreground">
                      ({completedCount}/{totalCount})
                    </span>
                  )}
                </Label>
              </div>

              {/* Subtasks List */}
              <div className="space-y-2">
                {subtasks.map((subtask) => (
                  <div key={subtask.id} className="flex items-center gap-2 group">
                    <Checkbox
                      checked={subtask.completed}
                      onCheckedChange={(checked) => toggleSubtask(subtask.id, !!checked)}
                    />
                    <span className={cn(
                      "flex-1 text-sm",
                      subtask.completed && "line-through text-muted-foreground"
                    )}>
                      {subtask.title}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100"
                      onClick={() => deleteSubtask(subtask.id)}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>

              {/* Add Subtask */}
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-muted-foreground" />
                <Input
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                  placeholder="Add a subtask..."
                  className="flex-1 border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 px-0 h-8"
                  onKeyDown={(e) => e.key === 'Enter' && handleAddSubtask()}
                />
              </div>
            </div>

            <Separator />

            {/* Comments */}
            <div className="space-y-3">
              <Label className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Comments
                {comments.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    ({comments.length})
                  </span>
                )}
              </Label>

              {/* Comments List */}
              <div className="space-y-3">
                {comments.map((comment) => (
                  <div key={comment.id} className="bg-muted/50 rounded-lg p-3 group">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium">
                        {comment.user_id === user?.id ? 'You' : 'Team Member'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(comment.created_at), 'MMM d, h:mm a')}
                        </span>
                        {comment.user_id === user?.id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-5 w-5 opacity-0 group-hover:opacity-100"
                            onClick={() => deleteComment(comment.id)}
                          >
                            <Trash2 className="h-3 w-3 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm">{comment.content}</p>
                  </div>
                ))}
              </div>

              {/* Add Comment */}
              <div className="flex items-center gap-2">
                <Textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Add a comment..."
                  className="flex-1 min-h-[60px]"
                />
                <Button 
                  size="icon" 
                  onClick={handleAddComment}
                  disabled={!newComment.trim()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </ScrollArea>

        {/* Footer Actions */}
        <div className="p-4 border-t flex items-center justify-between">
          <Button variant="destructive" size="sm" onClick={handleDelete}>
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
