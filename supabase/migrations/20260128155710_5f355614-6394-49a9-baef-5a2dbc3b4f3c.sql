-- Update has_role function to treat 'manager' as an umbrella role
-- that includes owner and developer (matching frontend behavior)
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND (
        role = _role
        OR (
          _role = 'manager'::public.app_role
          AND role IN ('owner'::public.app_role, 'developer'::public.app_role)
        )
      )
  );
$$;