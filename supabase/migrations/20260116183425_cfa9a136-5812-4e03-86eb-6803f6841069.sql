-- Fix RLS policy for canvas_objections to include WITH CHECK clause
DROP POLICY IF EXISTS "Managers and reps can manage objections" ON canvas_objections;

CREATE POLICY "Managers and reps can manage objections" ON canvas_objections
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM sales_model_canvas smc
    WHERE smc.id = canvas_objections.canvas_id 
    AND has_client_access(auth.uid(), smc.client_id)
  )
  AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM sales_model_canvas smc
    WHERE smc.id = canvas_objections.canvas_id 
    AND has_client_access(auth.uid(), smc.client_id)
  )
  AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
);