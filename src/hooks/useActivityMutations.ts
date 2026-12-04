import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface ActivityData {
  subject: string;
  type: string;
  due_date?: string;
  due_time?: string;
  done?: boolean;
  note?: string;
}

interface Activity {
  id: string;
  pipedrive_id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  done: boolean;
}

export function useActivityMutations(clientId: string) {
  const [isLoading, setIsLoading] = useState(false);

  const markAsDone = async (activityId: string, done?: boolean): Promise<boolean> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-activity', {
        body: {
          action: 'mark_done',
          activity_id: activityId,
          client_id: clientId,
          data: done !== undefined ? { done } : undefined,
        },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to update activity');

      toast.success(data.done ? 'Atividade marcada como feita!' : 'Atividade reaberta!');
      return true;
    } catch (error: any) {
      console.error('Error marking activity as done:', error);
      toast.error('Erro ao atualizar atividade');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const createActivity = async (
    dealPipedriveId: string,
    activityData: ActivityData
  ): Promise<Activity | null> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-activity', {
        body: {
          action: 'create',
          deal_pipedrive_id: dealPipedriveId,
          client_id: clientId,
          data: activityData,
        },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to create activity');

      toast.success('Atividade criada com sucesso!');
      return data.activity;
    } catch (error: any) {
      console.error('Error creating activity:', error);
      toast.error('Erro ao criar atividade');
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const updateActivity = async (
    activityId: string,
    activityData: Partial<ActivityData>
  ): Promise<boolean> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-activity', {
        body: {
          action: 'update',
          activity_id: activityId,
          client_id: clientId,
          data: activityData,
        },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to update activity');

      toast.success('Atividade atualizada!');
      return true;
    } catch (error: any) {
      console.error('Error updating activity:', error);
      toast.error('Erro ao atualizar atividade');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const deleteActivity = async (activityId: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-activity', {
        body: {
          action: 'delete',
          activity_id: activityId,
          client_id: clientId,
        },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to delete activity');

      toast.success('Atividade excluída!');
      return true;
    } catch (error: any) {
      console.error('Error deleting activity:', error);
      toast.error('Erro ao excluir atividade');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    markAsDone,
    createActivity,
    updateActivity,
    deleteActivity,
    isLoading,
  };
}
