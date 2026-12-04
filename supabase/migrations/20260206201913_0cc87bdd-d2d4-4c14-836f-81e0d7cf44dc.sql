CREATE POLICY "Managers can update meetings"
  ON public.meetings
  FOR UPDATE
  TO authenticated
  USING (
    has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
    OR is_owner(auth.uid())
  );