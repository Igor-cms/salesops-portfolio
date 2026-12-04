-- Copiloto: objetivo da mensagem escolhido pelo AE.
--
-- A cadência e a base de conhecimento descrevem o funil inteiro, e sem um
-- objetivo declarado o modelo empilhava os passos numa mensagem só
-- (qualificação + trial order + pedido de call no mesmo DM de Instagram).
--
-- O objetivo é decisão do AE, não regra fixa de negócio: o copilot-suggest
-- deriva um default do objetivo da etapa (canvas_stage_config.objective) e o
-- AE troca no card quando quiser outra coisa. Guardar o valor efetivo aqui é o
-- que faz o card reabrir mostrando o que foi usado depois de um reload.
--
-- NULL = nenhum objetivo pôde ser derivado; nesse caso o prompt manda perseguir
-- o objetivo da etapa como está escrito.

ALTER TABLE public.copilot_suggestions
  ADD COLUMN IF NOT EXISTS intent text;

DO $mig$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'copilot_suggestions_intent_check'
       AND conrelid = 'public.copilot_suggestions'::regclass
  ) THEN
    ALTER TABLE public.copilot_suggestions
      ADD CONSTRAINT copilot_suggestions_intent_check
      CHECK (intent IS NULL OR intent IN ('book_call', 'qualify', 'present_offer', 'follow_up'));
  END IF;
END $mig$;

COMMENT ON COLUMN public.copilot_suggestions.intent IS
  'Objetivo da mensagem usado na geração: book_call | qualify | present_offer | follow_up. NULL = derivado do objetivo da etapa em texto livre. Escolha do AE tem prioridade sobre o default.';
