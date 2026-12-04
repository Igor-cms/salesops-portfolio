-- Allow managers to view approved profiles
-- This enables managers like demo-user-1@example.com to see team members in check-in settings
CREATE POLICY "Managers can view approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'manager'::app_role) AND is_approved = true
);