-- Drop existing policy to recreate with proper WITH CHECK
DROP POLICY IF EXISTS "Users can manage own logs" ON public.daily_checkin_logs;

-- Recreate with proper WITH CHECK clause
CREATE POLICY "Users can manage own logs"
  ON public.daily_checkin_logs
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Add INSERT policy for Managers
CREATE POLICY "Managers can insert logs for any user"
  ON public.daily_checkin_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));

-- Add INSERT policy for Owners
CREATE POLICY "Owners can insert logs for any user"
  ON public.daily_checkin_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (is_owner(auth.uid()));

-- Add INSERT policy for Developers
CREATE POLICY "Developers can insert logs for any user"
  ON public.daily_checkin_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (has_role(auth.uid(), 'developer'::app_role));