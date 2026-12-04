-- Policy 1: Developers can view all approved profiles
CREATE POLICY "Developers can view all approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'developer') AND is_approved = true
);

-- Policy 2: Developers can view all roles
CREATE POLICY "Developers can view all roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'developer')
);

-- Policy 3: Developers can view all client assignments
CREATE POLICY "Developers can view all assignments"
ON public.client_user_assignments
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'developer')
);