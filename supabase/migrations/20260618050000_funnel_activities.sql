-- Plano de ação por funil: atividades que o time vai executar para mover uma
-- métrica daquele funil. Quantitativas têm meta diária; qualitativas são
-- feito/não-feito. sort_order = importância (reordenável arrastando).
CREATE TABLE IF NOT EXISTS public.funnel_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL,
  pipeline_pipedrive_id text,
  target_metric text,
  activity text,
  responsible text,
  due_date date,
  kind text NOT NULL DEFAULT 'binary',   -- 'quantitative' | 'binary'
  daily_target int,                       -- quantas por dia (quantitative)
  done boolean NOT NULL DEFAULT false,    -- feito? (binary)
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.funnel_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view funnel_activities"
  ON public.funnel_activities FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Managers can manage funnel_activities"
  ON public.funnel_activities FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));

CREATE INDEX IF NOT EXISTS funnel_activities_client_pipeline_idx
  ON public.funnel_activities (client_id, pipeline_pipedrive_id, sort_order);
