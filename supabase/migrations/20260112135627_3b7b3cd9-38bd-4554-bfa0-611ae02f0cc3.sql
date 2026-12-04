CREATE POLICY "Developers can view all logs"
ON public.daily_checkin_logs
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'developer')
);