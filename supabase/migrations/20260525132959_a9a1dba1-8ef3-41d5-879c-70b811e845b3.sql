CREATE TABLE IF NOT EXISTS public.pipeline_monthly_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL,
  pipeline_pipedrive_id text NOT NULL,
  month int NOT NULL CHECK (month BETWEEN 1 AND 12),
  year int NOT NULL,
  revenue_target numeric NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (client_id, pipeline_pipedrive_id, month, year)
);

ALTER TABLE public.pipeline_monthly_targets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Managers can manage pipeline_monthly_targets" ON public.pipeline_monthly_targets;
DROP POLICY IF EXISTS "Authenticated users can view pipeline_monthly_targets" ON public.pipeline_monthly_targets;
DROP POLICY IF EXISTS "Authenticated users can manage pipeline_monthly_targets" ON public.pipeline_monthly_targets;

CREATE POLICY "Authenticated users can manage pipeline_monthly_targets"
  ON public.pipeline_monthly_targets FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);