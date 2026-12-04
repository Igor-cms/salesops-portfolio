import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface CopilotSuggestion {
  id: string;
  situation_summary: string;
  suggested_message: string;
  message_channel: 'instagram' | 'whatsapp' | 'email' | 'call' | 'other';
  next_activity: {
    type: string;
    subject: string;
    days_from_now: number;
    note: string;
  } | null;
  suggested_stage_id?: string | null;
  suggested_stage_name?: string | null;
  stage_change_reason?: string | null;
  learned_rule?: string | null;
  // v3: avaliação crítica da atividade em fila, com racional baseado no
  // histórico completo da conta. "replace" => next_activity é a substituta.
  activity_assessment?: {
    verdict: 'keep' | 'replace';
    rationale: string;
  } | null;
  // v4: objetivo efetivo da mensagem e se veio do default (objetivo da etapa)
  // em vez de uma escolha explícita do AE.
  intent?: CopilotIntent | null;
  intent_auto?: boolean;
}

// Objetivo da mensagem. Quem decide é o AE; o default sai do objetivo da etapa
// (canvas_stage_config.objective) e a trava de oferta vale em todos eles.
export type CopilotIntent = 'book_call' | 'qualify' | 'present_offer' | 'follow_up';

export const COPILOT_INTENTS: { value: CopilotIntent; label: string; hint: string }[] = [
  { value: 'book_call', label: 'Marcar call', hint: 'termina num convite concreto de conversa' },
  { value: 'qualify', label: 'Qualificar', hint: 'uma pergunta só, sem oferta' },
  { value: 'present_offer', label: 'Apresentar oferta', hint: 'libera preço, MOQ e trial order' },
  { value: 'follow_up', label: 'Follow-up', hint: 'retoma o que ficou em aberto' },
];

export const intentLabel = (intent?: CopilotIntent | null) =>
  COPILOT_INTENTS.find(i => i.value === intent)?.label ?? 'objetivo da etapa';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCopilotIntent(value: unknown): value is CopilotIntent {
  return value === 'book_call' || value === 'qualify' || value === 'present_offer' || value === 'follow_up';
}

function isMessageChannel(value: unknown): value is CopilotSuggestion['message_channel'] {
  return value === 'instagram' || value === 'whatsapp' || value === 'email' || value === 'call' || value === 'other';
}

export function isCopilotSuggestion(value: unknown): value is CopilotSuggestion {
  if (
    !isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.situation_summary !== 'string'
    || typeof value.suggested_message !== 'string'
    || !isMessageChannel(value.message_channel)
  ) {
    return false;
  }

  const activity = value.next_activity;
  const validActivity = activity === null || (
    isRecord(activity)
    && typeof activity.type === 'string'
    && typeof activity.subject === 'string'
    && typeof activity.days_from_now === 'number'
    && typeof activity.note === 'string'
  );
  if (!validActivity) return false;

  const stringOptionals = ['suggested_stage_id', 'suggested_stage_name', 'stage_change_reason', 'learned_rule'];
  if (stringOptionals.some((key) => key in value && value[key] !== null && typeof value[key] !== 'string')) {
    return false;
  }

  const assessment = value.activity_assessment;
  if (
    assessment !== undefined
    && assessment !== null
    && (
      !isRecord(assessment)
      || (assessment.verdict !== 'keep' && assessment.verdict !== 'replace')
      || typeof assessment.rationale !== 'string'
    )
  ) {
    return false;
  }

  return (value.intent === undefined || value.intent === null || isCopilotIntent(value.intent))
    && (value.intent_auto === undefined || typeof value.intent_auto === 'boolean');
}

export async function getFunctionErrorMessage(error: unknown): Promise<string> {
  const message = isRecord(error) && typeof error.message === 'string'
    ? error.message
    : 'Function request failed';
  const context = isRecord(error) ? error.context : null;
  if (!(context instanceof Response)) return message;

  try {
    const body: unknown = await context.json();
    return isRecord(body) && typeof body.error === 'string' && body.error ? body.error : message;
  } catch {
    return message;
  }
}

interface SuggestInput {
  clientId: string;
  dealPipedriveId: string;
  activityPipedriveId?: string | null;
  // v2: regeneração corrigida por feedback do vendedor
  feedbackText?: string;
  previousMessage?: string;
  // v4: objetivo escolhido pelo AE; ausente = default do objetivo da etapa
  intent?: CopilotIntent;
}

export function useCopilotSuggest() {
  return useMutation({
    mutationFn: async (input: SuggestInput): Promise<CopilotSuggestion> => {
      const { data, error } = await supabase.functions.invoke<unknown>('copilot-suggest', {
        body: {
          clientId: input.clientId,
          dealPipedriveId: input.dealPipedriveId,
          activityPipedriveId: input.activityPipedriveId ?? null,
          feedbackText: input.feedbackText || undefined,
          previousMessage: input.previousMessage || undefined,
          intent: input.intent || undefined,
        },
      });
      if (error) {
        throw new Error(await getFunctionErrorMessage(error));
      }
      if (!isRecord(data)) throw new Error('Invalid copilot suggestion response');
      if (typeof data.error === 'string' && data.error) throw new Error(data.error);
      if (!isCopilotSuggestion(data.suggestion)) throw new Error('Invalid copilot suggestion response');
      return data.suggestion;
    },
  });
}

// Aprova uma regra aprendida por feedback: entra em client_brand_voice
// .learned_rules e passa a valer em TODAS as sugestões futuras da conta.
export async function approveLearnedRule(
  clientId: string,
  rule: string,
  sourceSuggestionId: string,
) {
  const { data: bv } = await supabase
    .from('client_brand_voice')
    .select('learned_rules')
    .eq('client_id', clientId)
    .maybeSingle();
  const rules = Array.isArray(bv?.learned_rules) ? bv.learned_rules : [];
  if (rules.some((r: { rule: string }) => r.rule === rule)) return;
  const { error } = await supabase
    .from('client_brand_voice')
    .upsert(
      {
        client_id: clientId,
        learned_rules: [
          ...rules,
          { rule, source_suggestion_id: sourceSuggestionId, created_at: new Date().toISOString() },
        ],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_id' },
    );
  if (error) throw error;
}

// Marca o desfecho da sugestão (aceita/editada/descartada) p/ medir eficácia.
export async function resolveSuggestion(
  suggestionId: string,
  status: 'accepted' | 'edited_accepted' | 'dismissed',
  finalMessage?: string,
) {
  await supabase
    .from('copilot_suggestions')
    .update({
      status,
      final_message: finalMessage ?? null,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', suggestionId);
}
