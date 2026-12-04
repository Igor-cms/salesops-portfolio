-- Create a table for tracking hypotheses per planning
CREATE TABLE IF NOT EXISTS planning_hypotheses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES monthly_planning(id) ON DELETE CASCADE,
  hypothesis_title text NOT NULL,
  hypothesis_description text,
  validation_method text,
  key_metric text,
  current_value numeric,
  target_value numeric,
  status text DEFAULT 'testing',
  result_notes text,
  sort_order integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS on planning_hypotheses
ALTER TABLE planning_hypotheses ENABLE ROW LEVEL SECURITY;

-- Create policies for planning_hypotheses using has_role function
CREATE POLICY "Users can view planning hypotheses for their clients"
  ON planning_hypotheses FOR SELECT
  USING (
    planning_id IN (
      SELECT mp.id FROM monthly_planning mp
      JOIN client_user_assignments cua ON cua.client_id = mp.client_id
      WHERE cua.user_id = auth.uid()
    )
  );

CREATE POLICY "Managers can manage planning hypotheses"
  ON planning_hypotheses FOR ALL
  USING (
    planning_id IN (
      SELECT mp.id FROM monthly_planning mp
      JOIN client_user_assignments cua ON cua.client_id = mp.client_id
      WHERE cua.user_id = auth.uid()
    ) AND public.has_role(auth.uid(), 'manager')
  );

-- Create table for key business metrics history
CREATE TABLE IF NOT EXISTS planning_metrics_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id uuid NOT NULL REFERENCES monthly_planning(id) ON DELETE CASCADE,
  metric_name text NOT NULL,
  previous_value numeric,
  current_value numeric,
  change_explanation text,
  recorded_at timestamp with time zone DEFAULT now()
);

-- Enable RLS on planning_metrics_history  
ALTER TABLE planning_metrics_history ENABLE ROW LEVEL SECURITY;

-- Create policies for planning_metrics_history
CREATE POLICY "Users can view metrics history for their clients"
  ON planning_metrics_history FOR SELECT
  USING (
    planning_id IN (
      SELECT mp.id FROM monthly_planning mp
      JOIN client_user_assignments cua ON cua.client_id = mp.client_id
      WHERE cua.user_id = auth.uid()
    )
  );

CREATE POLICY "Managers can manage metrics history"
  ON planning_metrics_history FOR ALL
  USING (
    planning_id IN (
      SELECT mp.id FROM monthly_planning mp
      JOIN client_user_assignments cua ON cua.client_id = mp.client_id
      WHERE cua.user_id = auth.uid()
    ) AND public.has_role(auth.uid(), 'manager')
  );