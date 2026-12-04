ALTER TABLE public.commission_rules
  DROP CONSTRAINT IF EXISTS commission_rules_rule_type_check;

ALTER TABLE public.commission_rules
  ADD CONSTRAINT commission_rules_rule_type_check
  CHECK (
    rule_type = ANY (
      ARRAY[
        'percentage'::text,
        'per_product'::text,
        'bonus'::text,
        'activity'::text,
        'percentage_revenue_total'::text
      ]
    )
  );