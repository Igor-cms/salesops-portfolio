-- Create pipedrive_pipelines table to store pipeline names
CREATE TABLE public.pipedrive_pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL,
  pipedrive_id text NOT NULL,
  name text NOT NULL,
  active_flag boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

-- Enable RLS
ALTER TABLE public.pipedrive_pipelines ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Managers can manage pipelines"
ON public.pipedrive_pipelines FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Users can view pipelines for assigned clients"
ON public.pipedrive_pipelines FOR SELECT
USING (has_client_access(auth.uid(), client_id));

-- Create funnel_revenue_targets table for revenue breakdown by funnel
CREATE TABLE public.funnel_revenue_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL,
  pipeline_id text NOT NULL,
  pipeline_name text,
  mix_percentage numeric(5,2) DEFAULT 0,
  target_revenue numeric DEFAULT 0,
  actual_revenue numeric DEFAULT 0,
  target_orders integer DEFAULT 0,
  actual_orders integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(planning_id, pipeline_id)
);

-- Enable RLS
ALTER TABLE public.funnel_revenue_targets ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Managers can manage funnel revenue targets"
ON public.funnel_revenue_targets FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Users can view funnel revenue targets"
ON public.funnel_revenue_targets FOR SELECT
USING (EXISTS (
  SELECT 1 FROM monthly_planning mp
  WHERE mp.id = funnel_revenue_targets.planning_id
  AND has_client_access(auth.uid(), mp.client_id)
));

-- Add indexes
CREATE INDEX idx_pipedrive_pipelines_client ON public.pipedrive_pipelines(client_id);
CREATE INDEX idx_funnel_revenue_targets_planning ON public.funnel_revenue_targets(planning_id);