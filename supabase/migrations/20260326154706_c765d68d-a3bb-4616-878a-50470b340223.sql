
-- Drop old restrictive policy
DROP POLICY IF EXISTS "Owners can manage roles" ON public.user_roles;

-- Create new policy allowing owners AND developers to manage roles
CREATE POLICY "Owners and developers can manage roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'))
WITH CHECK (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'));
