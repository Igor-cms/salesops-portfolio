-- Copiloto Fase 5 — captura de conversa por texto.
-- `extracted`: o que a IA leu da conversa (interlocutor, empresa, e-mails,
-- telefones, resumo) + candidatos de match quando ambíguo (status needs_match).
ALTER TABLE public.copilot_captures
  ADD COLUMN IF NOT EXISTS extracted jsonb;
