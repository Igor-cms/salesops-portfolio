-- Copiloto — Qualidade (docs/copiloto-qualidade.md, Etapas 1 e 3).
-- Traces de cada chamada de IA + casos de teste (golden set) para evals.

-- Etapa 1: rastreamento. Escrita só pelas edge functions (service role);
-- leitura só manager/owner — o prompt contém conversas de clientes.
CREATE TABLE IF NOT EXISTS public.copilot_llm_traces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid,
  fn text NOT NULL,                -- copilot-suggest | copilot-ingest | meeting-summarize
  model text,
  system_prompt text,
  user_prompt text,
  response_text text,              -- JSON bruto devolvido pelo modelo
  input_tokens integer,
  output_tokens integer,
  estimated_cost_usd numeric,
  latency_ms integer,
  suggestion_id uuid,
  capture_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS copilot_llm_traces_client_created_idx
  ON public.copilot_llm_traces (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS copilot_llm_traces_suggestion_idx
  ON public.copilot_llm_traces (suggestion_id);

ALTER TABLE public.copilot_llm_traces ENABLE ROW LEVEL SECURITY;

CREATE POLICY "llm_traces_select_manager"
  ON public.copilot_llm_traces FOR SELECT
  USING (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND (client_id IS NULL OR public.has_client_access(auth.uid(), client_id))
  );
-- Sem policy de INSERT/UPDATE/DELETE: só service role escreve.

-- Etapa 3: golden set — casos congelados p/ rodar evals antes de mudar prompt.
CREATE TABLE IF NOT EXISTS public.copilot_eval_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  system_prompt text NOT NULL,
  user_prompt text NOT NULL,
  criteria text NOT NULL,          -- o que a resposta DEVE cumprir (texto livre p/ o juiz)
  source_trace_id uuid,
  source_suggestion_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.copilot_eval_cases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "eval_cases_manage_manager"
  ON public.copilot_eval_cases FOR ALL
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND public.has_role(auth.uid(), 'manager'::app_role)
  )
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id)
    AND public.has_role(auth.uid(), 'manager'::app_role)
  );

-- Cliente externo do portal: nunca.
DO $do$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['copilot_llm_traces', 'copilot_eval_cases'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS deny_external_client_%I ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY deny_external_client_%I ON public.%I AS RESTRICTIVE FOR ALL USING (NOT public.is_external_client(auth.uid())) WITH CHECK (NOT public.is_external_client(auth.uid()))',
      t, t
    );
  END LOOP;
END
$do$;

-- Retenção: traces guardam conversas de clientes — 90 dias e fora.
SELECT cron.schedule(
  'copilot-traces-retention',
  '30 5 * * *',
  $$ DELETE FROM public.copilot_llm_traces WHERE created_at < now() - interval '90 days' $$
);
