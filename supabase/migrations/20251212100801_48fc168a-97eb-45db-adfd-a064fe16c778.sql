-- Add daily_target column to daily_checkin_goals table
ALTER TABLE public.daily_checkin_goals
ADD COLUMN daily_target NUMERIC DEFAULT NULL;

-- Add comment to clarify usage
COMMENT ON COLUMN public.daily_checkin_goals.daily_target IS 'Daily target value when is_auto_calculated is false. If set, this takes precedence over monthly_target calculation.';