-- Allow owners AND developers to update profiles (needed for approving pending users).
-- Previously only "Owners can update all profiles" existed, so developers triggered a
-- silent RLS rejection on the approval flow (UPDATE matching 0 rows returns no error).

DROP POLICY IF EXISTS "Owners can update all profiles" ON public.profiles;

CREATE POLICY "Approvers can update profiles"
ON public.profiles
FOR UPDATE
TO authenticated
USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'))
WITH CHECK (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'));
