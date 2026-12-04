
-- Replace the overly permissive INSERT policy with a restrictive one
-- Only the SECURITY DEFINER trigger function inserts, so no authenticated user needs direct INSERT
DROP POLICY "System can insert notifications" ON public.notifications;

CREATE POLICY "No direct insert by users"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (false);
