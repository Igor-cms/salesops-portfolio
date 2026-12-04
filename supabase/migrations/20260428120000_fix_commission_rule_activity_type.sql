-- Fix legacy commission_rules rows where rule_type='percentage' was saved with
-- activity_type=NULL by the rule editor. The runtime resolver
-- (useCommissionData / useCommissionTotal) filters rules by
-- activity_type === 'deal', so these rows produced R$ 0 commission silently.
--
-- All percentage rules apply to deals (there is no 'percentage of meeting'
-- semantic); backfill is safe.

UPDATE public.commission_rules
SET activity_type = 'deal'
WHERE rule_type = 'percentage'
  AND activity_type IS NULL;
