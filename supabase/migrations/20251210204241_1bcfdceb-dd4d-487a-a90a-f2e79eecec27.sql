-- Create function to check if user is owner
CREATE OR REPLACE FUNCTION public.is_owner(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'owner'
  )
$$;

-- Add owner role to demo-user-1@example.com
INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'owner'::app_role
FROM public.profiles p
WHERE LOWER(p.email) = 'demo-user-1@example.com'
ON CONFLICT (user_id, role) DO NOTHING;

-- Update RLS policies for profiles
DROP POLICY IF EXISTS "Managers can view all profiles" ON public.profiles;
CREATE POLICY "Owners can view all profiles" ON public.profiles
FOR SELECT USING (is_owner(auth.uid()));

CREATE POLICY "Owners can update all profiles" ON public.profiles
FOR UPDATE USING (is_owner(auth.uid()));

-- Update user_roles RLS to allow owners to manage roles
DROP POLICY IF EXISTS "Managers can manage roles" ON public.user_roles;
CREATE POLICY "Owners can manage roles" ON public.user_roles
FOR ALL USING (is_owner(auth.uid()));