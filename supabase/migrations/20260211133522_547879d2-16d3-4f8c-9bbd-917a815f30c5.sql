DROP POLICY IF EXISTS "Managers and reps can manage objections" ON canvas_objections;
DROP POLICY IF EXISTS "Users can view objections" ON canvas_objections;

CREATE POLICY "Users can view objections" ON canvas_objections
  FOR SELECT USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers and reps can manage objections" ON canvas_objections
  FOR ALL USING (
    has_client_access(auth.uid(), client_id)
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  ) WITH CHECK (
    has_client_access(auth.uid(), client_id)
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );