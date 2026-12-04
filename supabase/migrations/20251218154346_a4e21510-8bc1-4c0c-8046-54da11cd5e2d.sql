-- Add manager_direction and manager_question columns to daily_checkin_logs
-- to preserve the exact context the user saw during check-in
ALTER TABLE public.daily_checkin_logs 
ADD COLUMN IF NOT EXISTS manager_direction text,
ADD COLUMN IF NOT EXISTS manager_question text;