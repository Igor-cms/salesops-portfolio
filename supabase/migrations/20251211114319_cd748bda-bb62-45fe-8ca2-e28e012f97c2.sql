-- Allow owners to delete unapproved profiles
CREATE POLICY "Owners can delete unapproved profiles"
ON public.profiles
FOR DELETE
TO authenticated
USING (is_owner(auth.uid()) AND is_approved = false);