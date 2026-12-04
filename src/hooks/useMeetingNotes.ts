import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export type MeetingNoteSource = 'google_meet' | 'manual_note' | 'phone_call';

export interface MeetingActionItem {
  id: string;
  note_id: string;
  client_id: string;
  title: string;
  description: string | null;
  suggested_assignee: string | null;
  suggested_due_date: string | null;
  suggested_priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'proposed' | 'approved' | 'rejected';
  created_task_id: string | null;
}

export interface MeetingNote {
  id: string;
  client_id: string;
  meeting_id: string | null;
  source: MeetingNoteSource;
  title: string | null;
  guest_company: string | null;
  raw_text: string;
  summary: string | null;
  status: 'pending' | 'summarized' | 'reviewed';
  occurred_at: string | null;
  created_by: string | null;
  created_at: string;
  meeting_action_items: MeetingActionItem[];
}

export interface CreateNoteInput {
  clientId: string;
  source: MeetingNoteSource;
  title?: string;
  guestCompany?: string;
  rawText: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMeetingPriority(value: unknown): value is MeetingActionItem['suggested_priority'] {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'urgent';
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    isRecord(error)
    && typeof error.message === 'string'
    && error.message
  ) {
    return error.message;
  }
  return fallback;
}

export function useMeetingNotes(clientFilter?: string) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [notes, setNotes] = useState<MeetingNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  const fetchNotes = useCallback(async () => {
    if (!user) return;
    try {
      let query = supabase
        .from('meeting_notes')
        .select('*, meeting_action_items(*)')
        .order('created_at', { ascending: false });

      if (clientFilter && clientFilter !== 'all') {
        query = query.eq('client_id', clientFilter);
      }

      const { data, error } = await query;
      if (error) throw error;
      setNotes((data || []) as MeetingNote[]);
    } catch (error) {
      console.error('Error fetching meeting notes:', error);
    }
  }, [user, clientFilter]);

  useEffect(() => {
    if (user) {
      setIsLoading(true);
      fetchNotes().finally(() => setIsLoading(false));
    }
  }, [user, fetchNotes]);

  // Insere a nota, chama a IA e grava resumo + atividades propostas.
  const createAndSummarize = async (input: CreateNoteInput) => {
    if (!user) return null;
    setIsProcessing(true);
    try {
      // 1. Cria a nota (pending)
      const { data: note, error: noteError } = await supabase
        .from('meeting_notes')
        .insert({
          client_id: input.clientId,
          source: input.source,
          title: input.title || null,
          guest_company: input.guestCompany || null,
          raw_text: input.rawText,
          status: 'pending',
          created_by: user.id,
        })
        .select()
        .single();
      if (noteError) throw noteError;

      // 2. Chama o motor de IA
      const { data: ai, error: aiError } = await supabase.functions.invoke<unknown>('meeting-summarize', {
        body: { rawText: input.rawText, source: input.source },
      });
      if (aiError) throw aiError;
      if (!isRecord(ai)) throw new Error('Invalid meeting summary response');
      if (ai.error) {
        throw new Error(typeof ai.error === 'string' ? ai.error : 'Failed to generate meeting summary');
      }

      // 3. Grava resumo + status
      const { error: updateError } = await supabase
        .from('meeting_notes')
        .update({ summary: typeof ai.summary === 'string' ? ai.summary || null : null, status: 'summarized' })
        .eq('id', note.id);
      if (updateError) throw updateError;

      // 4. Insere as atividades propostas
      const items = (Array.isArray(ai.actionItems) ? ai.actionItems : []).flatMap((item) => {
        if (!isRecord(item) || typeof item.title !== 'string') return [];
        return [{
          note_id: note.id,
          client_id: input.clientId,
          title: item.title,
          description: typeof item.description === 'string' ? item.description : null,
          suggested_priority: isMeetingPriority(item.priority) ? item.priority : 'medium',
          status: 'proposed' as const,
        }];
      });
      if (items.length > 0) {
        const { error: itemsError } = await supabase.from('meeting_action_items').insert(items);
        if (itemsError) throw itemsError;
      }

      toast({
        title: 'Resumo gerado',
        description: `${items.length} atividade(s) proposta(s) para revisão.`,
      });
      await fetchNotes();
      return note.id;
    } catch (error) {
      toast({
        title: 'Erro ao processar',
        description: getErrorMessage(error, 'Falha ao gerar o resumo'),
        variant: 'destructive',
      });
      return null;
    } finally {
      setIsProcessing(false);
    }
  };

  // Aprovar = cria a task de verdade e marca a atividade como aprovada.
  const approveActionItem = async (
    item: MeetingActionItem,
    overrides: { assignee?: string; dueDate?: string | null; priority?: string },
  ) => {
    if (!user) return false;
    try {
      const { data: task, error: taskError } = await supabase
        .from('tasks')
        .insert({
          client_id: item.client_id,
          assigned_to: overrides.assignee || item.suggested_assignee || user.id,
          created_by: user.id,
          title: item.title,
          description: item.description,
          due_date: overrides.dueDate ?? item.suggested_due_date ?? null,
          priority: overrides.priority || item.suggested_priority || 'medium',
          status: 'pending',
        })
        .select()
        .single();
      if (taskError) throw taskError;

      const { error: itemError } = await supabase
        .from('meeting_action_items')
        .update({ status: 'approved', created_task_id: task.id })
        .eq('id', item.id);
      if (itemError) throw itemError;

      toast({ title: 'Atividade aprovada', description: 'Tarefa criada no gestor.' });
      await fetchNotes();
      return true;
    } catch (error) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao aprovar atividade'),
        variant: 'destructive',
      });
      return false;
    }
  };

  const rejectActionItem = async (itemId: string) => {
    try {
      const { error } = await supabase
        .from('meeting_action_items')
        .update({ status: 'rejected' })
        .eq('id', itemId);
      if (error) throw error;
      await fetchNotes();
      return true;
    } catch (error) {
      toast({ title: 'Erro', description: getErrorMessage(error, 'Falha ao rejeitar atividade'), variant: 'destructive' });
      return false;
    }
  };

  const deleteNote = async (noteId: string) => {
    try {
      const { error } = await supabase.from('meeting_notes').delete().eq('id', noteId);
      if (error) throw error;
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      toast({ title: 'Nota removida' });
      return true;
    } catch (error) {
      toast({ title: 'Erro', description: getErrorMessage(error, 'Falha ao remover nota'), variant: 'destructive' });
      return false;
    }
  };

  return {
    notes,
    isLoading,
    isProcessing,
    fetchNotes,
    createAndSummarize,
    approveActionItem,
    rejectActionItem,
    deleteNote,
  };
}
