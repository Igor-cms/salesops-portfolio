-- Permite que Owner, Developer e Manager gerenciem registros em user_roles.
-- has_role(uid, 'manager') retorna true para owner/developer/manager por design.
-- Restringe a atribuicao da role 'owner' apenas a owners ou developers
-- (manager nao pode se auto-promover a owner via API direta).

DROP POLICY IF EXISTS "Owners and developers can manage roles" ON public.user_roles;

CREATE POLICY "Managers, developers and owners can manage roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'manager')
)
WITH CHECK (
  public.has_role(auth.uid(), 'manager')
  AND (
    role <> 'owner'::public.app_role
    OR public.is_owner(auth.uid())
    OR public.has_role(auth.uid(), 'developer')
  )
);
