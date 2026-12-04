import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

// Capturas de conversa do Copiloto (Fase 5). O processamento é assíncrono na
// edge function copilot-ingest; aqui a lista faz polling curto enquanto houver
// captura pending/processing, e para quando tudo estiver resolvido.

export interface CaptureCandidate {
  person_pipedrive_id: string;
  person_name: string | null;
  org_name: string | null;
  deal_pipedrive_id: string | null;
  deal_title: string | null;
  source: string;
  /** Soma dos sinais que apontaram para este deal (ver copilot_match_capture). */
  score?: number;
}

export interface CopilotCapture {
  id: string;
  source: 'image' | 'text';
  channel: string | null;
  raw_text: string | null;
  status: 'pending' | 'processing' | 'ready' | 'needs_match' | 'error';
  matched_person_pipedrive_id: string | null;
  matched_deal_pipedrive_id: string | null;
  match_confidence: number | null;
  error_message: string | null;
  extracted: {
    contact_name?: string;
    company_name?: string;
    conversation_summary?: string;
    /** Melhor palpite quando o match não foi automático — o front confirma. */
    suggested_deal_pipedrive_id?: string | null;
    suggested_reason?: string | null;
    candidates?: CaptureCandidate[];
  } | null;
  created_at: string;
}

export function useCopilotCaptures(clientId: string | null | undefined) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['copilot-captures', clientId],
    enabled: !!clientId,
    refetchInterval: query => {
      const items = (query.state.data ?? []) as CopilotCapture[];
      return items.some(c => c.status === 'pending' || c.status === 'processing') ? 3500 : false;
    },
    queryFn: async (): Promise<CopilotCapture[]> => {
      const { data, error } = await (supabase as any)
        .from('copilot_captures')
        .select('id, source, channel, raw_text, status, matched_person_pipedrive_id, matched_deal_pipedrive_id, match_confidence, error_message, extracted, created_at')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(12);
      if (error) throw error;
      return data || [];
    },
  });

  const ingest = useMutation({
    mutationFn: async (input: { rawText?: string; imagePath?: string; channel: string }) => {
      const { data, error } = await supabase.functions.invoke('copilot-ingest', {
        body: { clientId, rawText: input.rawText, imagePath: input.imagePath, channel: input.channel },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['copilot-captures', clientId] }),
  });

  // Sobe o print no bucket privado (pasta do usuário) e dispara a ingestão.
  const ingestImage = async (file: File, channel: string) => {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) throw new Error('Não autenticado');
    if (file.size > 8 * 1024 * 1024) throw new Error('Print muito grande (máx. 8MB)');
    const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('copilot-captures')
      .upload(path, file, { contentType: file.type || 'image/png' });
    if (uploadError) throw new Error(`Falha no upload: ${uploadError.message}`);
    return ingest.mutateAsync({ imagePath: path, channel });
  };

  const manualMatch = useMutation({
    mutationFn: async (input: { captureId: string; dealPipedriveId: string }) => {
      const { data, error } = await supabase.functions.invoke('copilot-ingest', {
        body: { clientId, captureId: input.captureId, dealPipedriveId: input.dealPipedriveId },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (_data, variables) => {
      // Marca processing na hora: além do feedback imediato, é o que religa o
      // polling (refetchInterval só roda com captura pending/processing).
      qc.setQueryData(['copilot-captures', clientId], (old: CopilotCapture[] | undefined) =>
        (old || []).map(c => (c.id === variables.captureId ? { ...c, status: 'processing' as const } : c)),
      );
      qc.invalidateQueries({ queryKey: ['copilot-captures', clientId] });
    },
  });

  return {
    captures: query.data ?? [],
    isLoading: query.isLoading,
    ingest,
    ingestImage,
    manualMatch,
    refetch: query.refetch,
  };
}

// Sugestão gerada para uma captura (status ready)
export function useCaptureSuggestion(captureId: string | null) {
  return useQuery({
    queryKey: ['capture-suggestion', captureId],
    enabled: !!captureId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('copilot_suggestions')
        .select('id, deal_pipedrive_id, situation_summary, suggested_message, next_activity, suggested_stage_id, status')
        .eq('capture_id', captureId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

// Busca livre de deals para desambiguação manual (por nome de pessoa ou título)
export async function searchDealsForMatch(clientId: string, term: string) {
  const like = `%${term.trim()}%`;
  const [byPerson, byTitle] = await Promise.all([
    (supabase as any)
      .from('pipedrive_persons')
      .select('pipedrive_id, name')
      .eq('client_id', clientId)
      .ilike('name', like)
      .limit(5),
    (supabase as any)
      .from('pipedrive_deals')
      .select('pipedrive_id, title, person_pipedrive_id')
      .eq('client_id', clientId)
      .eq('status', 'open')
      .ilike('title', like)
      .limit(5),
  ]);
  const results: { deal_pipedrive_id: string; label: string }[] = [];
  for (const d of byTitle.data || []) {
    results.push({ deal_pipedrive_id: d.pipedrive_id, label: d.title || d.pipedrive_id });
  }
  for (const p of byPerson.data || []) {
    const { data: deals } = await (supabase as any)
      .from('pipedrive_deals')
      .select('pipedrive_id, title')
      .eq('client_id', clientId)
      .eq('person_pipedrive_id', p.pipedrive_id)
      .eq('status', 'open')
      .limit(3);
    for (const d of deals || []) {
      results.push({ deal_pipedrive_id: d.pipedrive_id, label: `${d.title || d.pipedrive_id} — ${p.name}` });
    }
  }
  const seen = new Set<string>();
  return results.filter(r => (seen.has(r.deal_pipedrive_id) ? false : (seen.add(r.deal_pipedrive_id), true)));
}
