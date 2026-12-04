import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { calculateNextDueDate, RecurrencePattern } from '@/lib/recurrence';
import { format } from 'date-fns';

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    typeof error === 'object'
    && error !== null
    && 'message' in error
    && typeof error.message === 'string'
    && error.message
  ) {
    return error.message;
  }
  return fallback;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  status: string;
  priority: string;
  client_id: string;
  pipedrive_deal_id: string | null;
  position: number;
  status_id: string | null;
  created_at: string;
  completed_at: string | null;
  assigned_to: string;
  created_by?: string | null;
  goal_task_id?: string | null;
  is_recurring?: boolean;
  recurrence_pattern?: RecurrencePattern | null;
  recurrence_day?: number | null;
}

export interface TaskStatus {
  id: string;
  name: string;
  color: string;
  position: number;
  is_default: boolean;
  client_id: string | null;
}

export interface TaskSubtask {
  id: string;
  task_id: string;
  title: string;
  completed: boolean;
  position: number;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: {
    full_name: string | null;
    email: string;
  };
}

export interface Deal {
  id: string;
  pipedrive_id: string;
  title: string | null;
  organization_name: string | null;
  client_id?: string;
}

export function useTasks() {
  const { user, effectiveIsManager, effectiveUserId } = useAuth();
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [statuses, setStatuses] = useState<TaskStatus[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchTasks = useCallback(async () => {
    if (!user) return;

    // Use effective values for ViewAs mode
    const targetUserId = effectiveUserId || user.id;

    try {
      let query = supabase
        .from('tasks')
        .select('*')
        .order('position', { ascending: true })
        .order('due_date', { ascending: true, nullsFirst: false });

      if (!effectiveIsManager) {
        query = query.or(`assigned_to.eq.${targetUserId},created_by.eq.${targetUserId}`);
      }

      const { data, error } = await query;
      if (error) throw error;
      setTasks((data || []) as Task[]);
    } catch (error) {
      console.error('Error fetching tasks:', error);
    }
  }, [user, effectiveIsManager, effectiveUserId]);

  const fetchStatuses = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('task_statuses')
        .select('*')
        .order('position', { ascending: true });

      if (error) throw error;
      setStatuses((data || []) as TaskStatus[]);
    } catch (error) {
      console.error('Error fetching statuses:', error);
    }
  }, []);

  const fetchDeals = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('pipedrive_deals')
        .select('id, pipedrive_id, title, organization_name, client_id')
        .eq('status', 'open')
        .order('title');

      if (error) throw error;
      setDeals(data || []);
    } catch (error) {
      console.error('Error fetching deals:', error);
    }
  }, []);

  useEffect(() => {
    if (user) {
      setIsLoading(true);
      Promise.all([fetchTasks(), fetchStatuses(), fetchDeals()])
        .finally(() => setIsLoading(false));
    }
  }, [user, fetchTasks, fetchStatuses, fetchDeals]);

  const createTask = async (taskData: Partial<Task>) => {
    if (!user) return null;

    try {
      const { data, error } = await supabase
        .from('tasks')
        .insert({
          title: taskData.title || '',
          client_id: taskData.client_id || '',
          assigned_to: taskData.assigned_to || user.id,
          created_by: user.id,
          description: taskData.description,
          due_date: taskData.due_date,
          priority: taskData.priority || 'medium',
          status: taskData.status || 'pending',
          pipedrive_deal_id: taskData.pipedrive_deal_id,
          position: taskData.position || 0,
          is_recurring: taskData.is_recurring || false,
          recurrence_pattern: taskData.recurrence_pattern || null,
          recurrence_day: taskData.recurrence_day || null,
        })
        .select()
        .single();

      if (error) throw error;
      setTasks(prev => [...prev, data as Task]);
      toast({ title: 'Task Created' });
      return data;
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to create task'),
        variant: 'destructive',
      });
      return null;
    }
  };

  const updateTask = async (taskId: string, updates: Partial<Task>) => {
    try {
      const { error } = await supabase
        .from('tasks')
        .update(updates)
        .eq('id', taskId);

      if (error) throw error;
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...updates } : t));
      return true;
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to update task'),
        variant: 'destructive',
      });
      return false;
    }
  };

  const deleteTask = async (taskId: string) => {
    try {
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', taskId);

      if (error) throw error;
      setTasks(prev => prev.filter(t => t.id !== taskId));
      toast({ title: 'Task Deleted' });
      return true;
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to delete task'),
        variant: 'destructive',
      });
      return false;
    }
  };

  const toggleTaskStatus = async (task: Task) => {
    const isCompleting = task.status !== 'completed';
    const newStatus = isCompleting ? 'completed' : 'pending';
    const updates: Partial<Task> = { 
      status: newStatus,
      completed_at: isCompleting ? new Date().toISOString() : null,
    };
    
    const success = await updateTask(task.id, updates);
    
    // If completing a recurring task, create the next occurrence
    if (success && isCompleting && task.is_recurring && task.recurrence_pattern && task.due_date) {
      const nextDueDate = calculateNextDueDate(
        new Date(task.due_date),
        task.recurrence_pattern,
        task.recurrence_day
      );
      
      await createTask({
        title: task.title,
        description: task.description,
        client_id: task.client_id,
        assigned_to: task.assigned_to,
        priority: task.priority,
        pipedrive_deal_id: task.pipedrive_deal_id,
        position: task.position,
        due_date: format(nextDueDate, 'yyyy-MM-dd'),
        is_recurring: true,
        recurrence_pattern: task.recurrence_pattern,
        recurrence_day: task.recurrence_day,
      });
      
      toast({ title: 'Nova tarefa recorrente criada!' });
    }
    
    return success;
  };

  const updateTaskPosition = async (taskId: string, newPosition: number, newStatus?: string) => {
    const updates: Partial<Task> = { position: newPosition };
    if (newStatus) updates.status = newStatus;
    return updateTask(taskId, updates);
  };

  const getStatusColor = (statusName: string) => {
    const status = statuses.find(s => s.name.toLowerCase() === statusName.toLowerCase());
    return status?.color || '#6b7280';
  };

  return {
    tasks,
    setTasks,
    statuses,
    deals,
    isLoading,
    fetchTasks,
    fetchStatuses,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskStatus,
    updateTaskPosition,
    getStatusColor,
  };
}

export function useSubtasks(taskId: string | null) {
  const { toast } = useToast();
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchSubtasks = useCallback(async () => {
    if (!taskId) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('task_subtasks')
        .select('*')
        .eq('task_id', taskId)
        .order('position', { ascending: true });

      if (error) throw error;
      setSubtasks((data || []) as TaskSubtask[]);
    } catch (error) {
      console.error('Error fetching subtasks:', error);
    } finally {
      setIsLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    fetchSubtasks();
  }, [fetchSubtasks]);

  const addSubtask = async (title: string) => {
    if (!taskId) return null;
    try {
      const { data, error } = await supabase
        .from('task_subtasks')
        .insert({
          task_id: taskId,
          title,
          position: subtasks.length,
        })
        .select()
        .single();

      if (error) throw error;
      setSubtasks(prev => [...prev, data as TaskSubtask]);
      return data;
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to add subtask'),
        variant: 'destructive',
      });
      return null;
    }
  };

  const toggleSubtask = async (subtaskId: string, completed: boolean) => {
    try {
      const { error } = await supabase
        .from('task_subtasks')
        .update({ completed })
        .eq('id', subtaskId);

      if (error) throw error;
      setSubtasks(prev => prev.map(s => s.id === subtaskId ? { ...s, completed } : s));
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to update subtask'),
        variant: 'destructive',
      });
    }
  };

  const deleteSubtask = async (subtaskId: string) => {
    try {
      const { error } = await supabase
        .from('task_subtasks')
        .delete()
        .eq('id', subtaskId);

      if (error) throw error;
      setSubtasks(prev => prev.filter(s => s.id !== subtaskId));
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to delete subtask'),
        variant: 'destructive',
      });
    }
  };

  return {
    subtasks,
    isLoading,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
    completedCount: subtasks.filter(s => s.completed).length,
    totalCount: subtasks.length,
  };
}

export function useTaskComments(taskId: string | null) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchComments = useCallback(async () => {
    if (!taskId) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('task_comments')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setComments((data || []) as TaskComment[]);
    } catch (error) {
      console.error('Error fetching comments:', error);
    } finally {
      setIsLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    fetchComments();
  }, [fetchComments]);

  const addComment = async (content: string) => {
    if (!taskId || !user) return null;
    try {
      const { data, error } = await supabase
        .from('task_comments')
        .insert({
          task_id: taskId,
          user_id: user.id,
          content,
        })
        .select()
        .single();

      if (error) throw error;
      setComments(prev => [...prev, data as TaskComment]);
      return data;
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to add comment'),
        variant: 'destructive',
      });
      return null;
    }
  };

  const deleteComment = async (commentId: string) => {
    try {
      const { error } = await supabase
        .from('task_comments')
        .delete()
        .eq('id', commentId);

      if (error) throw error;
      setComments(prev => prev.filter(c => c.id !== commentId));
    } catch (error) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to delete comment'),
        variant: 'destructive',
      });
    }
  };

  return {
    comments,
    isLoading,
    addComment,
    deleteComment,
  };
}
