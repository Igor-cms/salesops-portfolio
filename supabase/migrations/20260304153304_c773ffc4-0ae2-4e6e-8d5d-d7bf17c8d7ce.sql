
-- Table for multiple copy versions per cadence step
CREATE TABLE public.canvas_cadence_step_copies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id uuid NOT NULL REFERENCES public.canvas_cadence_steps(id) ON DELETE CASCADE,
  version_label text NOT NULL DEFAULT 'Version A',
  subject text,
  copy_template text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.canvas_cadence_step_copies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view step copies for accessible canvases"
  ON public.canvas_cadence_step_copies FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_step_copies.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can insert step copies for accessible canvases"
  ON public.canvas_cadence_step_copies FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_step_copies.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can update step copies for accessible canvases"
  ON public.canvas_cadence_step_copies FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_step_copies.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can delete step copies for accessible canvases"
  ON public.canvas_cadence_step_copies FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_step_copies.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

-- Table for conditional branching logic
CREATE TABLE public.canvas_cadence_conditions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id uuid NOT NULL REFERENCES public.canvas_cadence_steps(id) ON DELETE CASCADE,
  condition_type text NOT NULL,
  wait_days integer NOT NULL DEFAULT 0,
  target_action text NOT NULL,
  target_step_id uuid REFERENCES public.canvas_cadence_steps(id) ON DELETE SET NULL,
  target_stage_name text,
  task_description text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.canvas_cadence_conditions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view conditions for accessible canvases"
  ON public.canvas_cadence_conditions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_conditions.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can insert conditions for accessible canvases"
  ON public.canvas_cadence_conditions FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_conditions.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can update conditions for accessible canvases"
  ON public.canvas_cadence_conditions FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_conditions.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));

CREATE POLICY "Users can delete conditions for accessible canvases"
  ON public.canvas_cadence_conditions FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM canvas_cadence_steps cs
    JOIN canvas_cadence_flows cf ON cf.id = cs.cadence_flow_id
    JOIN sales_model_canvas smc ON smc.id = cf.canvas_id
    WHERE cs.id = canvas_cadence_conditions.step_id
    AND has_client_access(auth.uid(), smc.client_id)
  ));
