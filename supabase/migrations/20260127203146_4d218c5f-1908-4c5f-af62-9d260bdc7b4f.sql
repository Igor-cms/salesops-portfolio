-- Add column to store excluded user IDs for commission rules
ALTER TABLE public.commission_rules
ADD COLUMN excluded_user_ids uuid[] DEFAULT '{}';

-- Add a comment explaining the column
COMMENT ON COLUMN public.commission_rules.excluded_user_ids IS 'Array of user IDs that should be excluded from this commission rule';