-- Helper function for updated_at (idempotent)
CREATE OR REPLACE FUNCTION public.sp_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1) sp_stage_history
CREATE TABLE public.sp_stage_history (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL,
  deal_pipedrive_id TEXT NOT NULL,
  pipeline_id TEXT,
  from_stage_id TEXT,
  to_stage_id TEXT,
  changed_at TIMESTAMPTZ NOT NULL,
  is_resolved_event BOOLEAN NOT NULL DEFAULT false,
  resolved_status TEXT,
  pipedrive_flow_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sp_stage_history_dedupe_idx
  ON public.sp_stage_history (client_id, deal_pipedrive_id, COALESCE(pipedrive_flow_id, ''), changed_at);
CREATE INDEX sp_stage_history_client_pipeline_idx ON public.sp_stage_history (client_id, pipeline_id, changed_at DESC);
CREATE INDEX sp_stage_history_deal_idx ON public.sp_stage_history (client_id, deal_pipedrive_id);

ALTER TABLE public.sp_stage_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view stage history for assigned clients"
  ON public.sp_stage_history FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage stage history"
  ON public.sp_stage_history FOR ALL
  USING (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()))
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()));

-- 2) sp_expected_rates
CREATE TABLE public.sp_expected_rates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL,
  pipeline_id TEXT NOT NULL,
  from_stage_id TEXT NOT NULL,
  to_stage_id TEXT NOT NULL,
  expected_rate NUMERIC NOT NULL CHECK (expected_rate >= 0 AND expected_rate <= 1),
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, pipeline_id, from_stage_id, to_stage_id)
);
CREATE INDEX sp_expected_rates_client_pipeline_idx ON public.sp_expected_rates (client_id, pipeline_id);

ALTER TABLE public.sp_expected_rates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view expected rates for assigned clients"
  ON public.sp_expected_rates FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage expected rates"
  ON public.sp_expected_rates FOR ALL
  USING (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()))
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()));

-- 3) sp_planning_targets
CREATE TABLE public.sp_planning_targets (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL,
  pipeline_id TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  revenue_target NUMERIC NOT NULL DEFAULT 0,
  aov_override NUMERIC,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);
CREATE INDEX sp_planning_targets_client_period_idx
  ON public.sp_planning_targets (client_id, pipeline_id, period_start DESC);

ALTER TABLE public.sp_planning_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view planning targets for assigned clients"
  ON public.sp_planning_targets FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage planning targets"
  ON public.sp_planning_targets FOR ALL
  USING (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()))
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role) OR public.is_owner(auth.uid()));

-- 4) sp_view_preferences
CREATE TABLE public.sp_view_preferences (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  client_id UUID NOT NULL,
  calculated_rate_window TEXT NOT NULL DEFAULT '90d' CHECK (calculated_rate_window IN ('90d','180d','all','last_4_cohorts')),
  cohort_granularity TEXT NOT NULL DEFAULT 'monthly' CHECK (cohort_granularity IN ('weekly','monthly')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, client_id)
);

ALTER TABLE public.sp_view_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own preferences"
  ON public.sp_view_preferences FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own preferences"
  ON public.sp_view_preferences FOR INSERT
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own preferences"
  ON public.sp_view_preferences FOR UPDATE
  USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own preferences"
  ON public.sp_view_preferences FOR DELETE
  USING (auth.uid() = user_id);

-- Triggers
CREATE TRIGGER sp_expected_rates_updated_at
  BEFORE UPDATE ON public.sp_expected_rates
  FOR EACH ROW EXECUTE FUNCTION public.sp_set_updated_at();
CREATE TRIGGER sp_planning_targets_updated_at
  BEFORE UPDATE ON public.sp_planning_targets
  FOR EACH ROW EXECUTE FUNCTION public.sp_set_updated_at();
CREATE TRIGGER sp_view_preferences_updated_at
  BEFORE UPDATE ON public.sp_view_preferences
  FOR EACH ROW EXECUTE FUNCTION public.sp_set_updated_at();