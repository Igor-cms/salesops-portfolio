-- Rastreio de custo de IA (resumos de reunião) + base para teto mensal.
--
-- Cada chamada ao meeting-summarize grava aqui os tokens e o custo estimado em
-- USD. Serve para (a) visibilidade do gasto e (b) o teto mensal que a função
-- consulta antes de chamar a IA. Escrita é feita via service role (edge function);
-- leitura é restrita a managers (dado de custo da operação).

CREATE TABLE public.ai_usage_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fn TEXT NOT NULL DEFAULT 'meeting-summarize',
  model TEXT,
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  estimated_cost_usd NUMERIC(10, 5) DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_ai_usage_log_created_at ON public.ai_usage_log(created_at);

ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can view AI usage" ON public.ai_usage_log
  FOR SELECT USING (public.has_role(auth.uid(), 'manager'));
