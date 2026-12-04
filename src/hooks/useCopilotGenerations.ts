import { useCallback, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  CopilotIntent,
  CopilotSuggestion,
  getFunctionErrorMessage,
  isCopilotSuggestion,
  resolveSuggestion,
} from '@/hooks/useCopilotSuggest';

// Gerações assíncronas de mensagem no Copiloto. O estado vive na PÁGINA (não
// no cartão), então disparar em vários itens roda em paralelo e cada um segue
// gerando enquanto o vendedor abre outros. A fila lê o status por item p/
// mostrar a bolinha (gerando/pronto/erro).

export type GenStatus = 'generating' | 'ready' | 'error';

export interface GenState {
  status: GenStatus;
  suggestion?: CopilotSuggestion;
  message?: string; // rascunho editável (persiste entre navegações)
  error?: string;
}

interface GenerateOpts {
  feedbackText?: string;
  previousMessage?: string;
  // Objetivo da mensagem escolhido pelo AE no card; ausente = default do
  // objetivo da etapa, resolvido no copilot-suggest.
  intent?: CopilotIntent;
  // Trocar o objetivo e mandar gerar de novo é feedback sem texto: vale como
  // rejeição da sugestão anterior, igual ao feedback escrito.
  intentChanged?: boolean;
}

export function useCopilotGenerations(clientId: string | null) {
  const [states, setStates] = useState<Record<string, GenState>>({});

  const patch = useCallback((key: string, s: Partial<GenState>) => {
    setStates(prev => ({ ...prev, [key]: { ...prev[key], ...s } as GenState }));
  }, []);

  const generate = useCallback(
    async (key: string, dealPipedriveId: string, activityPipedriveId: string | null, opts?: GenerateOpts) => {
      if (!clientId) return;
      // Feedback = a sugestão anterior foi rejeitada (métrica de eficácia)
      // Guarda qual sugestão está sendo refeita: a nova nasce ligada a ela,
      // para a tela de qualidade mostrar pedido -> resultado -> desfecho.
      let substituida: string | null = null;
      if (opts?.feedbackText || opts?.intentChanged) {
        const prev = states[key]?.suggestion;
        if (prev) {
          substituida = prev.id;
          resolveSuggestion(prev.id, 'dismissed');
        }
      }
      patch(key, { status: 'generating', error: undefined });
      try {
        const { data, error } = await supabase.functions.invoke<unknown>('copilot-suggest', {
          body: {
            clientId,
            dealPipedriveId,
            activityPipedriveId: activityPipedriveId ?? null,
            feedbackText: opts?.feedbackText || undefined,
            previousMessage: opts?.previousMessage || undefined,
            replacesSuggestionId: substituida || undefined,
            intent: opts?.intent || undefined,
          },
        });
        if (error) {
          throw new Error(await getFunctionErrorMessage(error));
        }
        if (typeof data !== 'object' || data === null || Array.isArray(data)) {
          throw new Error('Invalid copilot suggestion response');
        }
        if ('error' in data && typeof data.error === 'string' && data.error) {
          throw new Error(data.error);
        }
        if (!('suggestion' in data) || !isCopilotSuggestion(data.suggestion)) {
          throw new Error('Invalid copilot suggestion response');
        }
        const suggestion: CopilotSuggestion = data.suggestion;
        setStates(prev => ({
          ...prev,
          [key]: { status: 'ready', suggestion, message: suggestion.suggested_message },
        }));
      } catch (e) {
        patch(key, { status: 'error', error: e instanceof Error ? e.message : 'Erro ao gerar' });
      }
    },
    [clientId, patch, states],
  );

  const setMessage = useCallback((key: string, message: string) => {
    patch(key, { message });
  }, [patch]);

  const clear = useCallback((key: string) => {
    setStates(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // Semeia uma sugestão já pronta (ex.: captura que já gerou no copilot-ingest)
  const seedReady = useCallback((key: string, suggestion: CopilotSuggestion) => {
    setStates(prev =>
      prev[key] ? prev : { ...prev, [key]: { status: 'ready', suggestion, message: suggestion.suggested_message } },
    );
  }, []);

  return { states, generate, setMessage, clear, seedReady };
}
