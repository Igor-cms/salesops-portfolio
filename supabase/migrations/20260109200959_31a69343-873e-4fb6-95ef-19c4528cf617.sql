-- Allow developers to update client settings
CREATE POLICY "Developers can update clients"
ON public.clients
FOR UPDATE
USING (public.has_role(auth.uid(), 'developer'))
WITH CHECK (public.has_role(auth.uid(), 'developer'));