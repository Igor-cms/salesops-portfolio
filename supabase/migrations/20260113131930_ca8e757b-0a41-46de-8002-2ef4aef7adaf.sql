-- Add policy for managers to view all user roles
CREATE POLICY "Managers can view all roles"
ON public.user_roles
FOR SELECT
USING (has_role(auth.uid(), 'manager'::app_role));