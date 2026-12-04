-- Copiloto: tornar mensurável quando o AE corrige o objetivo do copiloto.
--
-- Hoje gravamos só o objetivo EFETIVO (copilot_suggestions.intent). Com isso,
-- "o AE aceitou o automático" e "o AE corrigiu o automático" ficam idênticos no
-- banco, e a correção, que é o sinal mais valioso que o time produz, se perde.
--
-- Três colunas, nenhuma mudança de comportamento:
--   intent_suggested — o que a derivação automática (intentDoObjetivo, a partir
--                      de canvas_stage_config.objective) teria escolhido. NULL
--                      quando o texto do objetivo não casou com nada.
--   intent_source    — 'ae' quando a pessoa escolheu no seletor, 'auto' quando
--                      deixou no automático.
--   stage_id         — a etapa do deal NO MOMENTO da geração. O deal pode ter
--                      andado depois; agrupar por etapa atual daria número
--                      errado. É a dimensão que a análise vai usar.
--
-- Leitura pretendida:
--   correção  = intent_source = 'ae' AND intent IS DISTINCT FROM intent_suggested
--   confirmação = intent_source = 'ae' AND intent = intent_suggested
--   intocado  = intent_source = 'auto'
--
-- Correção repetida na mesma etapa aponta para canvas_stage_config.objective mal
-- cadastrado (ou para a derivação não reconhecer o texto), não para um erro da
-- mensagem em si. Uma correção isolada não quer dizer nada: o lead daquele deal
-- pode simplesmente estar num momento diferente.

ALTER TABLE public.copilot_suggestions
  ADD COLUMN IF NOT EXISTS intent_suggested text,
  ADD COLUMN IF NOT EXISTS intent_source text,
  ADD COLUMN IF NOT EXISTS stage_id text;

DO $mig$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'copilot_suggestions_intent_suggested_check'
       AND conrelid = 'public.copilot_suggestions'::regclass
  ) THEN
    ALTER TABLE public.copilot_suggestions
      ADD CONSTRAINT copilot_suggestions_intent_suggested_check
      CHECK (intent_suggested IS NULL OR intent_suggested IN ('book_call', 'qualify', 'present_offer', 'follow_up'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'copilot_suggestions_intent_source_check'
       AND conrelid = 'public.copilot_suggestions'::regclass
  ) THEN
    ALTER TABLE public.copilot_suggestions
      ADD CONSTRAINT copilot_suggestions_intent_source_check
      CHECK (intent_source IS NULL OR intent_source IN ('ae', 'auto'));
  END IF;
END $mig$;

COMMENT ON COLUMN public.copilot_suggestions.intent_suggested IS
  'Objetivo que a derivação automática teria escolhido a partir do objetivo da etapa. NULL = não deu para derivar.';
COMMENT ON COLUMN public.copilot_suggestions.intent_source IS
  'ae = a pessoa escolheu no seletor do card; auto = deixou no automático.';
COMMENT ON COLUMN public.copilot_suggestions.stage_id IS
  'Etapa do deal no momento da geração (pipedrive_stages.pipedrive_id). Congelada de propósito: o deal pode mudar de etapa depois.';

-- Consulta do degrau 2: onde o automático mais erra, por conta e etapa.
CREATE INDEX IF NOT EXISTS copilot_suggestions_intent_analise_idx
  ON public.copilot_suggestions (client_id, stage_id, intent_source);
