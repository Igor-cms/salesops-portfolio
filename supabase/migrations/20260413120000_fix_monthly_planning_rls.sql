-- Fix: Allow owner and developer roles to manage monthly_planning
-- Previously only 'manager' role was allowed, blocking owners and developers

DROP POLICY IF EXISTS "Managers can manage planning" ON public.monthly_planning;

CREATE POLICY "Managers can manage planning"
  ON public.monthly_planning FOR ALL
  USING (
    has_role(auth.uid(), 'manager'::app_role)
    OR is_owner(auth.uid())
    OR has_role(auth.uid(), 'developer'::app_role)
  );
