CREATE POLICY "Users with client access can view client_logins"
  ON public.client_logins
  FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));
