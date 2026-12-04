// "Foco do dia" do Copiloto: o recorte que o gestor definiu para a pessoa
// atacar hoje. Vale o foco individual; na falta dele, o foco geral da conta.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CustomTableClient } from './dbTypeBoundary';

const db = supabase as unknown as CustomTableClient;

export interface CopilotFocus {
  id: string;
  title: string;
  note: string | null;
  pipelineId: string | null;
  stageIds: string[];
  dealPipedriveIds: string[];
  targetUserId: string | null;
  focusDate: string;
}

interface CopilotFocusRow {
  id: string;
  client_id?: string | null;
  title: string;
  note: string | null;
  pipeline_id: string | null;
  stage_ids: string[] | null;
  deal_pipedrive_ids: string[] | null;
  target_user_id: string | null;
  focus_date: string;
  created_by?: string | null;
  updated_at?: string;
}

function hojeIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function useCopilotFocus(
  clientId: string | null | undefined,
  userId: string | null | undefined,
) {
  const qc = useQueryClient();
  const hoje = hojeIso();
  const queryKey = ['copilot-focus', clientId, userId, hoje];

  const query = useQuery({
    queryKey,
    enabled: !!clientId,
    staleTime: 60_000,
    queryFn: async (): Promise<CopilotFocus | null> => {
      const { data, error } = await db
        .from<CopilotFocusRow>('copilot_focus_lists')
        .select('id, title, note, pipeline_id, stage_ids, deal_pipedrive_ids, target_user_id, focus_date')
        .eq('client_id', clientId)
        .eq('focus_date', hoje)
        .or(userId ? `target_user_id.eq.${userId},target_user_id.is.null` : 'target_user_id.is.null');
      if (error) throw error;
      const linhas = data || [];
      if (linhas.length === 0) return null;
      // O foco individual manda sobre o geral da conta.
      const escolhida = linhas.find(l => l.target_user_id) ?? linhas[0];
      return {
        id: escolhida.id,
        title: escolhida.title,
        note: escolhida.note,
        pipelineId: escolhida.pipeline_id,
        stageIds: escolhida.stage_ids ?? [],
        dealPipedriveIds: escolhida.deal_pipedrive_ids ?? [],
        targetUserId: escolhida.target_user_id,
        focusDate: escolhida.focus_date,
      };
    },
  });

  const salvar = async (input: {
    title: string;
    note: string | null;
    pipelineId: string | null;
    stageIds: string[];
    targetUserId: string | null;
    createdBy: string | null;
  }) => {
    const { error } = await db.from<CopilotFocusRow>('copilot_focus_lists').upsert(
      {
        client_id: clientId,
        target_user_id: input.targetUserId,
        focus_date: hoje,
        title: input.title,
        note: input.note,
        pipeline_id: input.pipelineId,
        stage_ids: input.stageIds,
        created_by: input.createdBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: input.targetUserId ? 'client_id,target_user_id,focus_date' : 'client_id,focus_date' },
    );
    if (error) throw error;
    qc.invalidateQueries({ queryKey });
  };

  const remover = async (id: string) => {
    await db.from<CopilotFocusRow>('copilot_focus_lists').delete().eq('id', id);
    qc.invalidateQueries({ queryKey });
  };

  return { focus: query.data ?? null, isLoading: query.isLoading, salvar, remover };
}
