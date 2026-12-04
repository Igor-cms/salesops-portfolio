CREATE POLICY "Owner and Developer can delete suggestions"
ON public.suggestions FOR DELETE
TO authenticated
USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'::app_role));