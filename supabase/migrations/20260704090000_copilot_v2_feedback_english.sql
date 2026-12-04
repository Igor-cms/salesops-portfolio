-- Copiloto v2 (feedback do Demo Person, 2026-07-03):
-- 1) Toda a comunicação da SalesOps é em INGLÊS — default do brand voice vira
--    'en' e as linhas existentes em pt-BR são corrigidas.
-- 2) learned_rules: regras aprendidas via feedback do vendedor sobre as
--    sugestões (aprovadas uma a uma). Formato: [{rule, source_suggestion_id,
--    created_at}]. Entram em TODO prompt do copilot-suggest da conta.

ALTER TABLE public.client_brand_voice
  ALTER COLUMN language SET DEFAULT 'en';

UPDATE public.client_brand_voice
  SET language = 'en'
  WHERE language = 'pt-BR';

ALTER TABLE public.client_brand_voice
  ADD COLUMN IF NOT EXISTS learned_rules jsonb NOT NULL DEFAULT '[]'::jsonb;
