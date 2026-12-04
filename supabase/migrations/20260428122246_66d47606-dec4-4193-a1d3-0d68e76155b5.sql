DROP POLICY IF EXISTS "Owners can update all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Approvers can update profiles" ON public.profiles;

CREATE POLICY "Approvers can update profiles"
ON public.profiles
FOR UPDATE
TO authenticated
USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'))
WITH CHECK (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'));