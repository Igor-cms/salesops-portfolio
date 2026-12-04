
-- Allow all authenticated users to manage pipeline_monthly_targets
-- Previously only managers could INSERT/UPDATE/DELETE

DROP POLICY IF EXISTS "Managers can manage pipeline_monthly_targets" ON public.pipeline_monthly_targets;
DROP POLICY IF EXISTS "Authenticated users can view pipeline_monthly_targets" ON public.pipeline_monthly_targets;

CREATE POLICY "Authenticated users can manage pipeline_monthly_targets"
  ON public.pipeline_monthly_targets FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
