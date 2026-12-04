-- Drop existing policy
DROP POLICY IF EXISTS "Managers and reps can manage cadence flows" ON canvas_cadence_flows;

-- Create updated policy including owner role
CREATE POLICY "Managers owners and reps can manage cadence flows"
ON canvas_cadence_flows
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM sales_model_canvas smc
    WHERE smc.id = canvas_cadence_flows.canvas_id 
    AND has_client_access(auth.uid(), smc.client_id)
  )
  AND (
    has_role(auth.uid(), 'manager'::app_role) 
    OR has_role(auth.uid(), 'sales_rep'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM sales_model_canvas smc
    WHERE smc.id = canvas_cadence_flows.canvas_id 
    AND has_client_access(auth.uid(), smc.client_id)
  )
  AND (
    has_role(auth.uid(), 'manager'::app_role) 
    OR has_role(auth.uid(), 'sales_rep'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
  )
);