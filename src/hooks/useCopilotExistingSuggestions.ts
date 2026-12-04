// Copies que JÁ existem no banco para os deals da fila.
//
// Sem isto, abrir um card mostrava só a copy da cadência e o botão "Gerar
// mensagem com IA", mesmo quando a copy já tinha sido escrita — inclusive
// quando a própria lista de prioridades dizia "copy pronta". A sugestão
// existia, ninguém ia buscá-la.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CopilotSuggestion } from '@/hooks/useCopilotSuggest';

/** Traz a sugestão mais recente AINDA VÁLIDA de cada deal informado. */
export function useCopilotExistingSuggestions(
  clientId: string | null | undefined,
  dealIds: string[],
) {
  const chave = [...dealIds].sort().join(',');
  return useQuery({
    queryKey: ['copilot-existing-suggestions', clientId, chave],
    enabled: !!clientId && dealIds.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<Map<string, CopilotSuggestion>> => {
      const porDeal = new Map<string, CopilotSuggestion>();
      // .in() em blocos: a URL do PostgREST estoura com muitos ids.
      for (let i = 0; i < dealIds.length; i += 100) {
        const { data, error } = await (supabase as any)
          .from('copilot_suggestions')
          .select('id, deal_pipedrive_id, situation_summary, suggested_message, final_message, next_activity, suggested_stage_id, status, created_at')
          .eq('client_id', clientId)
          // Descartada foi recusada pelo vendedor: ressuscitá-la seria pior
          // do que não ter copy nenhuma.
          .neq('status', 'dismissed')
          .not('suggested_message', 'is', null)
          .in('deal_pipedrive_id', dealIds.slice(i, i + 100))
          .order('created_at', { ascending: false });
        if (error) throw error;
        for (const linha of data || []) {
          const deal = String(linha.deal_pipedrive_id);
          // A consulta vem do mais novo para o mais antigo: o primeiro vence.
          if (porDeal.has(deal)) continue;
          porDeal.set(deal, {
            id: linha.id,
            situation_summary: linha.situation_summary || '',
            // O que foi de fato enviado manda sobre o que a IA propôs.
            suggested_message: linha.final_message || linha.suggested_message || '',
            message_channel: 'other',
            next_activity: linha.next_activity ?? null,
            suggested_stage_id: linha.suggested_stage_id ?? null,
          } as CopilotSuggestion);
        }
      }
      return porDeal;
    },
  });
}
