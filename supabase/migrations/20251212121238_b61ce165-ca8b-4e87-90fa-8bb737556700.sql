-- Sales Model Canvas tables

-- Main canvas container per client per pipeline
CREATE TABLE public.sales_model_canvas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipeline_id TEXT NOT NULL,
  pipeline_name TEXT,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Stage enrichment data (links to pipedrive_stages)
CREATE TABLE public.canvas_stage_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES public.sales_model_canvas(id) ON DELETE CASCADE,
  pipedrive_stage_id TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  stage_order INTEGER NOT NULL DEFAULT 0,
  objective TEXT,
  exit_validation TEXT,
  stagnation_days INTEGER,
  loss_reasons TEXT[],
  target_conversion_rate NUMERIC,
  advancement_goal INTEGER,
  observations TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Cadence flows (sequence of actions for each stage)
CREATE TABLE public.canvas_cadence_flows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES public.sales_model_canvas(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  target_stage_id UUID REFERENCES public.canvas_stage_config(id) ON DELETE SET NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Individual cadence steps (Day 0, Day 1, etc)
CREATE TABLE public.canvas_cadence_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cadence_flow_id UUID NOT NULL REFERENCES public.canvas_cadence_flows(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL,
  channel TEXT NOT NULL, -- 'email', 'call', 'instagram', 'whatsapp', 'linkedin'
  action_type TEXT NOT NULL, -- 'initial_contact', 'follow_up', 'breakup', 'call_script'
  subject TEXT,
  copy_template TEXT,
  call_script TEXT,
  notes TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Objection handling library
CREATE TABLE public.canvas_objections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES public.sales_model_canvas(id) ON DELETE CASCADE,
  stage_config_id UUID REFERENCES public.canvas_stage_config(id) ON DELETE SET NULL,
  objection_category TEXT NOT NULL, -- 'price', 'timing', 'competition', 'authority', 'need'
  objection_text TEXT NOT NULL,
  response_template TEXT,
  effectiveness_score INTEGER, -- 1-5 rating
  use_count INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.sales_model_canvas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_stage_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_cadence_flows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_cadence_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_objections ENABLE ROW LEVEL SECURITY;

-- RLS Policies for sales_model_canvas
CREATE POLICY "Users can view canvas for assigned clients" ON public.sales_model_canvas
  FOR SELECT USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers and reps can manage canvas" ON public.sales_model_canvas
  FOR ALL USING (
    has_client_access(auth.uid(), client_id) AND 
    (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );

-- RLS Policies for canvas_stage_config
CREATE POLICY "Users can view stage config" ON public.canvas_stage_config
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
  );

CREATE POLICY "Managers and reps can manage stage config" ON public.canvas_stage_config
  FOR ALL USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );

-- RLS Policies for canvas_cadence_flows
CREATE POLICY "Users can view cadence flows" ON public.canvas_cadence_flows
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
  );

CREATE POLICY "Managers and reps can manage cadence flows" ON public.canvas_cadence_flows
  FOR ALL USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );

-- RLS Policies for canvas_cadence_steps
CREATE POLICY "Users can view cadence steps" ON public.canvas_cadence_steps
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM canvas_cadence_flows ccf 
      JOIN sales_model_canvas smc ON smc.id = ccf.canvas_id 
      WHERE ccf.id = cadence_flow_id AND has_client_access(auth.uid(), smc.client_id)
    )
  );

CREATE POLICY "Managers and reps can manage cadence steps" ON public.canvas_cadence_steps
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM canvas_cadence_flows ccf 
      JOIN sales_model_canvas smc ON smc.id = ccf.canvas_id 
      WHERE ccf.id = cadence_flow_id AND has_client_access(auth.uid(), smc.client_id)
    )
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );

-- RLS Policies for canvas_objections
CREATE POLICY "Users can view objections" ON public.canvas_objections
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
  );

CREATE POLICY "Managers and reps can manage objections" ON public.canvas_objections
  FOR ALL USING (
    EXISTS (SELECT 1 FROM sales_model_canvas smc WHERE smc.id = canvas_id AND has_client_access(auth.uid(), smc.client_id))
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );

-- Updated_at triggers
CREATE TRIGGER update_sales_model_canvas_updated_at BEFORE UPDATE ON public.sales_model_canvas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_canvas_stage_config_updated_at BEFORE UPDATE ON public.canvas_stage_config
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_canvas_cadence_flows_updated_at BEFORE UPDATE ON public.canvas_cadence_flows
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_canvas_cadence_steps_updated_at BEFORE UPDATE ON public.canvas_cadence_steps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_canvas_objections_updated_at BEFORE UPDATE ON public.canvas_objections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();