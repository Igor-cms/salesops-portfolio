
-- 1. Atualizar funcao para incluir developers e managers
CREATE OR REPLACE FUNCTION public.can_manage_commission_rules(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_owner(_user_id)
     OR public.has_role(_user_id, 'developer')
     OR public.has_role(_user_id, 'manager')
     OR EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE p.id = _user_id
         AND p.email IN ('demo-user-1@example.com', 'demo-user-1@example.com')
     );
$$;

-- 2. Atualizar politica de SELECT para cobrir target_user_ids
DROP POLICY IF EXISTS "Commission rules are viewable" ON commission_rules;
CREATE POLICY "Commission rules are viewable" ON commission_rules
  FOR SELECT TO authenticated
  USING (
    can_manage_commission_rules(auth.uid())
    OR (
      COALESCE(is_active, true) = true
      AND (
        COALESCE(scope, 'global') = 'global'
        OR user_id = auth.uid()
        OR (scope = 'specific_role' AND target_role IS NOT NULL AND has_role(auth.uid(), target_role))
        OR (scope = 'specific_user' AND auth.uid()::text = ANY(COALESCE(target_user_ids, '{}')))
      )
    )
  );
