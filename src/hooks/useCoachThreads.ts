// Histórico do Coach do CRM: conversas persistidas por (conta, pessoa), para
// retomar depois. Antes o chat era stateless e sumia ao fechar o painel.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CustomTableClient } from './dbTypeBoundary';

const db = supabase as unknown as CustomTableClient;

export interface CoachThread {
  id: string;
  title: string | null;
  updated_at: string;
  client_id?: string | null;
  user_id?: string | null;
}

export interface CoachStoredMessage {
  role: 'user' | 'assistant';
  content: string;
  tools_used: string[];
  proposals: unknown[];
}

interface CoachMessageRow {
  thread_id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: string[];
  proposals: unknown[];
}

export function useCoachThreads(clientId: string | null | undefined, userId: string | null | undefined) {
  const qc = useQueryClient();
  const queryKey = ['coach-threads', clientId, userId];

  const query = useQuery({
    queryKey,
    enabled: !!clientId && !!userId,
    queryFn: async (): Promise<CoachThread[]> => {
      const { data, error } = await db
        .from<CoachThread>('copilot_coach_threads')
        .select('id, title, updated_at')
        .eq('client_id', clientId)
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data || [];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey });

  /** Cria a thread na primeira pergunta; o título é a própria pergunta. */
  const createThread = async (firstQuestion: string): Promise<string | null> => {
    if (!clientId || !userId) return null;
    const { data, error } = await db
      .from<
        { id: string },
        { client_id: string; user_id: string; title: string }
      >('copilot_coach_threads')
      .insert({
        client_id: clientId,
        user_id: userId,
        title: firstQuestion.slice(0, 80),
      })
      .select('id')
      .single();
    if (error) return null;
    invalidate();
    return data?.id ?? null;
  };

  const appendMessage = async (threadId: string, m: CoachStoredMessage) => {
    await db.from<CoachMessageRow>('copilot_coach_messages').insert({
      thread_id: threadId,
      role: m.role,
      content: m.content,
      tools_used: m.tools_used,
      proposals: m.proposals,
    });
    await db
      .from<CoachThread>('copilot_coach_threads')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', threadId);
    invalidate();
  };

  const loadMessages = async (threadId: string): Promise<CoachStoredMessage[]> => {
    const { data, error } = await db
      .from<CoachStoredMessage>('copilot_coach_messages')
      .select('role, content, tools_used, proposals')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  };

  const deleteThread = async (threadId: string) => {
    await db.from<CoachThread>('copilot_coach_threads').delete().eq('id', threadId);
    invalidate();
  };

  return { threads: query.data ?? [], isLoading: query.isLoading, createThread, appendMessage, loadMessages, deleteThread };
}
