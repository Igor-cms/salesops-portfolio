import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

// Prompts versionados do Copiloto (copilot_prompts). Editar = criar versão
// nova ativa (a anterior fica no histórico); restaurar = copiar versão antiga
// como nova ativa. Escopo: global (client_id null) ou override por conta.

export interface CopilotPrompt {
  id: string;
  prompt_key: string;
  client_id: string | null;
  version: number;
  content: string;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

export function useCopilotPrompts(clientId: string | null) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['copilot-prompts', clientId],
    queryFn: async (): Promise<CopilotPrompt[]> => {
      let q = (supabase as any)
        .from('copilot_prompts')
        .select('id, prompt_key, client_id, version, content, notes, is_active, created_at')
        .order('version', { ascending: false });
      q = clientId ? q.or(`client_id.is.null,client_id.eq.${clientId}`) : q.is('client_id', null);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const save = useMutation({
    mutationFn: async (input: {
      promptKey: string;
      scopeClientId: string | null; // null = global
      content: string;
      notes: string;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const all = (query.data || []).filter(
        p => p.prompt_key === input.promptKey && p.client_id === input.scopeClientId,
      );
      const current = all.find(p => p.is_active);
      const nextVersion = all.length ? Math.max(...all.map(p => p.version)) + 1 : 1;

      if (current) {
        const { error: deactivateError } = await (supabase as any)
          .from('copilot_prompts')
          .update({ is_active: false })
          .eq('id', current.id);
        if (deactivateError) throw deactivateError;
      }
      const { error } = await (supabase as any).from('copilot_prompts').insert({
        prompt_key: input.promptKey,
        client_id: input.scopeClientId,
        version: nextVersion,
        content: input.content,
        notes: input.notes || null,
        is_active: true,
        created_by: auth.user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['copilot-prompts'] }),
  });

  // Remove o override da conta (volta a valer o global)
  const removeOverride = useMutation({
    mutationFn: async (input: { promptKey: string; scopeClientId: string }) => {
      const { error } = await (supabase as any)
        .from('copilot_prompts')
        .update({ is_active: false })
        .eq('prompt_key', input.promptKey)
        .eq('client_id', input.scopeClientId)
        .eq('is_active', true);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['copilot-prompts'] }),
  });

  return { prompts: query.data ?? [], isLoading: query.isLoading, save, removeOverride };
}
