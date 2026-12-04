-- O índice de dedupe de sp_stage_history era de EXPRESSÃO
-- (COALESCE(pipedrive_flow_id, '')), que o PostgREST/Supabase NÃO consegue mirar
-- num ON CONFLICT — por isso todo upsert da edge function sp-sync-stage-history
-- falhava (42P10) e a tabela ficava vazia.
--
-- Substitui por um índice único PLANO com NULLS NOT DISTINCT (PG15+), que o
-- upsert consegue usar como alvo de conflito e ainda deduplica linhas com
-- pipedrive_flow_id nulo.

-- Defesa: remove duplicatas eventuais antes de criar o índice único.
DELETE FROM public.sp_stage_history a
USING public.sp_stage_history b
WHERE a.id > b.id
  AND a.client_id = b.client_id
  AND a.deal_pipedrive_id = b.deal_pipedrive_id
  AND a.changed_at = b.changed_at
  AND COALESCE(a.pipedrive_flow_id, '') = COALESCE(b.pipedrive_flow_id, '');

DROP INDEX IF EXISTS public.sp_stage_history_dedupe_idx;

CREATE UNIQUE INDEX sp_stage_history_dedupe_idx
  ON public.sp_stage_history (client_id, deal_pipedrive_id, pipedrive_flow_id, changed_at)
  NULLS NOT DISTINCT;
