-- Function to check if user is approved (SECURITY DEFINER to avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.is_approved_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id AND is_approved = true
  );
$$;

-- Allow approved users to view all profiles (needed for resolving names in meetings/team pages)
CREATE POLICY "Approved users can view all profiles"
  ON public.profiles
  FOR SELECT
  USING (is_approved_user(auth.uid()));

-- Allow approved users to view all roles (needed for Team page member listing)
CREATE POLICY "Approved users can view all roles"
  ON public.user_roles
  FOR SELECT
  USING (is_approved_user(auth.uid()));

-- Allow approved users to view all calendar tokens (needed for Schedule page to load calendars)
CREATE POLICY "Approved users can view all calendar tokens"
  ON public.google_calendar_tokens
  FOR SELECT
  USING (is_approved_user(auth.uid()));
