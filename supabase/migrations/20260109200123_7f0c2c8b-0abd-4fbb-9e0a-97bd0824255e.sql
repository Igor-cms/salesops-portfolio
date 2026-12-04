-- Allow developers to view all clients
CREATE POLICY "Developers can view all clients"
ON public.clients
FOR SELECT
USING (public.has_role(auth.uid(), 'developer'));