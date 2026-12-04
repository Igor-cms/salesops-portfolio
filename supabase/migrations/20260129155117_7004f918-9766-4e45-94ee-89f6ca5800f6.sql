-- Drop existing policy
DROP POLICY IF EXISTS "Commission rules are viewable" ON public.commission_rules;

-- Create updated policy that includes specific_role check
CREATE POLICY "Commission rules are viewable"
ON public.commission_rules
FOR SELECT
TO authenticated
USING (
  public.can_manage_commission_rules(auth.uid()) 
  OR (
    COALESCE(is_active, true) = true 
    AND (
      -- Regras globais
      COALESCE(scope, 'global'::text) = 'global'::text
      -- Regras específicas do usuário
      OR user_id = auth.uid()
      -- Regras por role que se aplicam ao usuário
      OR (
        scope = 'specific_role' 
        AND target_role IS NOT NULL 
        AND public.has_role(auth.uid(), target_role::app_role)
      )
    )
  )
);