-- Captura estruturada para o dashboard SalesOps (Anexos A/B/C).
-- Cobre: motivo por cliente (reunião sem oferta / oferta recusada), ideal de AOV
-- e ação corretiva por funil, lag times em 3 horizontes, motivos de diferença em
-- Leads, 5 Whys, squad, e tabelas de plays e decisões por planejamento mensal.

-- 1) Motivo por reunião que não virou oferta (faz a UI existente funcionar).
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS no_offer_reason text;

-- 2) Motivo por oferta recusada: usa a coluna NATIVA pipedrive_deals.lost_reason
--    criada pela migration da réplica (20260611120000). Editá-la na UI dispara o
--    trigger pipedrive_outbox_capture, que propaga a edição de volta ao Pipedrive.
--    Nenhuma coluna nova necessária aqui.

-- 3) Ideal de AOV e ação corretiva POR FUNIL (mês a mês).
ALTER TABLE public.pipeline_monthly_targets
  ADD COLUMN IF NOT EXISTS aov_target numeric,
  ADD COLUMN IF NOT EXISTS corrective_action text;

-- 4) Lag times em 3 horizontes, motivos de diferença em Leads, 5 Whys e squad.
ALTER TABLE public.monthly_planning
  ADD COLUMN IF NOT EXISTS lag_leading_weeks int,
  ADD COLUMN IF NOT EXISTS lag_focus_weeks int,
  ADD COLUMN IF NOT EXISTS lag_revenue_weeks int,
  ADD COLUMN IF NOT EXISTS prospects_diff_reason text,
  ADD COLUMN IF NOT EXISTS meetings_diff_reason text,
  ADD COLUMN IF NOT EXISTS five_whys text,
  ADD COLUMN IF NOT EXISTS squad_attention text;

-- 5) Plays estruturados por mês (play | métrica que move | lag).
CREATE TABLE IF NOT EXISTS public.monthly_plays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.monthly_planning(id) ON DELETE CASCADE,
  play text,
  metric_moved text,
  lag_weeks int,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.monthly_plays ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view monthly_plays"
  ON public.monthly_plays FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Managers can manage monthly_plays"
  ON public.monthly_plays FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));

-- 6) Decisões para Demo Person por mês (decisão | recomendação do AM | implicações A vs B).
CREATE TABLE IF NOT EXISTS public.monthly_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES public.monthly_planning(id) ON DELETE CASCADE,
  decision text,
  recommendation text,
  implications text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.monthly_decisions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view monthly_decisions"
  ON public.monthly_decisions FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Managers can manage monthly_decisions"
  ON public.monthly_decisions FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));
