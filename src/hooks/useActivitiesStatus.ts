import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { format, startOfDay, isBefore } from 'date-fns';

interface Activity {
  id: string;
  pipedrive_id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  done: boolean | null;
  owner_email: string | null;
}

interface ActivitiesStatus {
  scheduledForDay: Activity[];
  overdue: Activity[];
  done: Activity[];
  notDone: Activity[];
  totalToDo: number;
  totalDone: number;
  isLoading: boolean;
  error: string | null;
}

export function useActivitiesStatus(
  clientId: string | undefined,
  userEmail: string | undefined,
  date?: Date
) {
  const [status, setStatus] = useState<ActivitiesStatus>({
    scheduledForDay: [],
    overdue: [],
    done: [],
    notDone: [],
    totalToDo: 0,
    totalDone: 0,
    isLoading: true,
    error: null,
  });

  const fetchActivities = useCallback(async () => {
    if (!clientId || !userEmail) {
      setStatus(prev => ({ ...prev, isLoading: false }));
      return;
    }

    try {
      const targetDate = date || new Date();
      const today = format(targetDate, 'yyyy-MM-dd');

      // Fetch activities for today
      const { data: todayActivities, error: todayError } = await supabase
        .from('pipedrive_activities')
        .select('*')
        .eq('client_id', clientId)
        .eq('owner_email', userEmail)
        .eq('due_date', today);

      if (todayError) throw todayError;

      // Fetch overdue activities (before today, not done)
      const { data: overdueActivities, error: overdueError } = await supabase
        .from('pipedrive_activities')
        .select('*')
        .eq('client_id', clientId)
        .eq('owner_email', userEmail)
        .lt('due_date', today)
        .eq('done', false);

      if (overdueError) throw overdueError;

      const scheduled = todayActivities || [];
      const overdue = overdueActivities || [];

      const done = scheduled.filter(a => a.done === true);
      const notDone = scheduled.filter(a => a.done !== true);

      setStatus({
        scheduledForDay: scheduled,
        overdue,
        done,
        notDone,
        totalToDo: scheduled.length + overdue.length,
        totalDone: done.length,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      console.error('Error fetching activities:', error);
      setStatus(prev => ({
        ...prev,
        isLoading: false,
        error: 'Erro ao carregar atividades',
      }));
    }
  }, [clientId, userEmail, date]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  return { ...status, refetch: fetchActivities };
}

// Helper to get activity counts for specific types
export function filterActivitiesByTypes(
  activities: Activity[],
  types: string[]
): Activity[] {
  if (!types || types.length === 0) return activities;
  return activities.filter(a => a.type && types.includes(a.type));
}

// Pipedrive activity types commonly used
export const PIPEDRIVE_ACTIVITY_TYPES = [
  { value: 'call', label: 'Ligação' },
  { value: 'meeting', label: 'Reunião' },
  { value: 'email', label: 'E-mail' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'task', label: 'Tarefa' },
  { value: 'deadline', label: 'Prazo' },
  { value: 'lunch', label: 'Almoço' },
  { value: 'no_show_meeting', label: 'Reunião (no-show)' },
  { value: 'unanswered_call', label: 'Ligação não atendida' },
];

// Rótulos extras de tipos que existem no CRM mas não se agenda por aqui —
// automações de cada conta e variações com erro de digitação no Pipedrive.
const EXTRA_TYPE_LABELS: Record<string, string> = {
  whastapp: 'WhatsApp (grafia do CRM)',
  whatstapp: 'WhatsApp (grafia do CRM)',
  unswered_call: 'Ligação não atendida (grafia do CRM)',
  group_email_: 'E-mail em massa',
  fup_insta_automacao: 'Follow-up Instagram (automação)',
  fup_insta_automation: 'Follow-up Instagram (automação)',
};

/**
 * Rótulo de um tipo de atividade. Cai para uma versão legível da própria chave
 * quando a conta usa um tipo que o app não conhece — nada fica sem nome, e
 * tipo novo no Pipedrive não exige deploy.
 */
export function activityTypeLabel(type: string | null | undefined): string {
  if (!type) return 'Tarefa';
  const known = PIPEDRIVE_ACTIVITY_TYPES.find(t => t.value === type);
  if (known) return known.label;
  if (EXTRA_TYPE_LABELS[type]) return EXTRA_TYPE_LABELS[type];
  return type
    .replace(/_+$/, '')
    .split('_')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// Pipedrive metric types for custom goals
export const PIPEDRIVE_METRIC_TYPES = [
  { value: 'activities_scheduled', label: 'Atividades Agendadas (dia)' },
  { value: 'activities_done', label: 'Atividades Concluídas (dia)' },
  { value: 'activities_overdue', label: 'Atividades Atrasadas' },
];
