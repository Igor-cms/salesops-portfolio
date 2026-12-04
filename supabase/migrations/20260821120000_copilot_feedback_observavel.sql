-- Feedback do vendedor vira dado, não só prompt.
--
-- Quando alguém pedia "refaz assim", o texto ia para o modelo e sumia: a
-- sugestão anterior virava 'dismissed' e a nova nascia solta. Não dava para
-- responder a pergunta que mais importa na tela de qualidade — o que foi
-- pedido, o que a IA gerou depois, e se dessa vez foi aceita.

ALTER TABLE public.copilot_suggestions
  ADD COLUMN IF NOT EXISTS feedback_text text,
  ADD COLUMN IF NOT EXISTS replaces_suggestion_id uuid
    REFERENCES public.copilot_suggestions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS copilot_suggestions_replaces_idx
  ON public.copilot_suggestions (replaces_suggestion_id)
  WHERE replaces_suggestion_id IS NOT NULL;
