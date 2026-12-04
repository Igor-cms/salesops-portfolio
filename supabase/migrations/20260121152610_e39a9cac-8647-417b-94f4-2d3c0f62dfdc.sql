-- 1) Fix: RLS enabled but no policy on password_reset_tokens
DROP POLICY IF EXISTS "Deny all access" ON public.password_reset_tokens;
CREATE POLICY "Deny all access" ON public.password_reset_tokens FOR ALL TO public USING (false) WITH CHECK (false);

-- 2) Commission rules: allow activity rule_type + adjust RLS to new access model
-- Ensure rule_type check allows 'activity'
ALTER TABLE public.commission_rules
  DROP CONSTRAINT IF EXISTS commission_rules_rule_type_check;

ALTER TABLE public.commission_rules
  ADD CONSTRAINT commission_rules_rule_type_check
  CHECK (rule_type = ANY (ARRAY['percentage'::text, 'per_product'::text, 'bonus'::text, 'activity'::text]));

-- Ensure scope is set correctly for existing rows
UPDATE public.commission_rules
SET scope = CASE WHEN user_id IS NULL THEN 'global' ELSE 'specific_user' END
WHERE scope IS NULL OR scope NOT IN ('global','specific_user');

-- RLS helper for commission rule management (only you + Alex + owner)
CREATE OR REPLACE FUNCTION public.can_manage_commission_rules(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_owner(_user_id)
     OR EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE p.id = _user_id
         AND p.email IN ('demo-user-1@example.com', 'demo-user-1@example.com')
     );
$$;

-- Replace existing policies
DROP POLICY IF EXISTS "Managers can manage commission rules" ON public.commission_rules;
DROP POLICY IF EXISTS "Users can view commission rules for assigned clients" ON public.commission_rules;

-- Everyone authenticated can see: active global rules + active rules assigned to them.
-- Admins (you/Alex/owner) can see all.
CREATE POLICY "Commission rules are viewable"
ON public.commission_rules
FOR SELECT
TO authenticated
USING (
  public.can_manage_commission_rules(auth.uid())
  OR (
    COALESCE(is_active, true) = true
    AND (
      COALESCE(scope, 'global') = 'global'
      OR user_id = auth.uid()
    )
  )
);

-- Only admins can insert/update/delete
CREATE POLICY "Commission rules insert"
ON public.commission_rules
FOR INSERT
TO authenticated
WITH CHECK (public.can_manage_commission_rules(auth.uid()));

CREATE POLICY "Commission rules update"
ON public.commission_rules
FOR UPDATE
TO authenticated
USING (public.can_manage_commission_rules(auth.uid()))
WITH CHECK (public.can_manage_commission_rules(auth.uid()));

CREATE POLICY "Commission rules delete"
ON public.commission_rules
FOR DELETE
TO authenticated
USING (public.can_manage_commission_rules(auth.uid()));

-- 3) Register default rules (idempotent)
-- R$2 por lead (geral)
INSERT INTO public.commission_rules (rule_type, scope, activity_type, fixed_amount, is_active)
SELECT 'activity', 'global', 'lead', 2.00, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.commission_rules
  WHERE rule_type = 'activity'
    AND COALESCE(scope,'global') = 'global'
    AND activity_type = 'lead'
    AND fixed_amount = 2.00
    AND COALESCE(is_active,true) = true
);

-- R$5 por reunião (geral)
INSERT INTO public.commission_rules (rule_type, scope, activity_type, fixed_amount, is_active)
SELECT 'activity', 'global', 'meeting', 5.00, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.commission_rules
  WHERE rule_type = 'activity'
    AND COALESCE(scope,'global') = 'global'
    AND activity_type = 'meeting'
    AND fixed_amount = 5.00
    AND COALESCE(is_active,true) = true
);

-- 1% da receita do funil "new client" (registrado como product_type='new_client')
INSERT INTO public.commission_rules (rule_type, scope, activity_type, percentage, product_type, is_active)
SELECT 'percentage', 'global', 'deal', 1.00, 'new_client', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.commission_rules
  WHERE rule_type = 'percentage'
    AND COALESCE(scope,'global') = 'global'
    AND activity_type = 'deal'
    AND percentage = 1.00
    AND product_type = 'new_client'
    AND COALESCE(is_active,true) = true
);

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_commission_rules_user_id ON public.commission_rules(user_id);
CREATE INDEX IF NOT EXISTS idx_commission_rules_scope_active ON public.commission_rules(scope, is_active);
CREATE INDEX IF NOT EXISTS idx_commission_rules_activity_type ON public.commission_rules(activity_type);