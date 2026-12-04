
-- 1. client_methodology_steps
CREATE TABLE public.client_methodology_steps (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  step_number integer NOT NULL,
  step_name text NOT NULL,
  status text NOT NULL DEFAULT 'not_started',
  notes text,
  completed_at timestamptz,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(client_id, step_number)
);

ALTER TABLE public.client_methodology_steps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can manage methodology steps" ON public.client_methodology_steps
  FOR ALL USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'owner'::app_role) OR has_role(auth.uid(), 'developer'::app_role));

CREATE POLICY "Users can view methodology steps for assigned clients" ON public.client_methodology_steps
  FOR SELECT USING (has_client_access(auth.uid(), client_id));

-- 2. client_bottlenecks
CREATE TABLE public.client_bottlenecks (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipeline_id text,
  stage_id text,
  bottleneck_type text,
  description text,
  is_active boolean DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_bottlenecks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can manage bottlenecks" ON public.client_bottlenecks
  FOR ALL USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'owner'::app_role) OR has_role(auth.uid(), 'developer'::app_role));

CREATE POLICY "Users can view bottlenecks for assigned clients" ON public.client_bottlenecks
  FOR SELECT USING (has_client_access(auth.uid(), client_id));

-- 3. strategy_hypotheses
CREATE TABLE public.strategy_hypotheses (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  bottleneck_id uuid REFERENCES public.client_bottlenecks(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'proposed',
  assigned_to uuid,
  team_members uuid[] DEFAULT '{}',
  tasks jsonb DEFAULT '[]',
  expected_outcome text,
  actual_outcome text,
  test_start_date date,
  test_end_date date,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.strategy_hypotheses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can manage hypotheses" ON public.strategy_hypotheses
  FOR ALL USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'owner'::app_role) OR has_role(auth.uid(), 'developer'::app_role));

CREATE POLICY "Users can view hypotheses for assigned clients" ON public.strategy_hypotheses
  FOR SELECT USING (has_client_access(auth.uid(), client_id));
