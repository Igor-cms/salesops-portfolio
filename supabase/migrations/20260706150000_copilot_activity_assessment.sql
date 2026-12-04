-- Copiloto v3: avaliação crítica da atividade atual.
--
-- A sugestão passa a carregar um julgamento explícito sobre a atividade em
-- fila ("keep" | "replace") com o racional baseado no histórico COMPLETO da
-- conta no CRM (vendas ganhas/perdidas e motivos, notas, atividades já
-- tentadas). Sempre sugestão — o vendedor decide no commit; nada é executado
-- automaticamente.

ALTER TABLE public.copilot_suggestions
  ADD COLUMN IF NOT EXISTS activity_assessment JSONB;

NOTIFY pgrst, 'reload schema';
