-- Add multiple questions support to daily_checkin_settings
ALTER TABLE public.daily_checkin_settings 
ADD COLUMN IF NOT EXISTS manager_questions jsonb DEFAULT '[]'::jsonb;

-- Add Pipedrive integration fields to daily_checkin_goals
ALTER TABLE public.daily_checkin_goals 
ADD COLUMN IF NOT EXISTS pipedrive_metric_type text,
ADD COLUMN IF NOT EXISTS pipedrive_activity_types jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS is_pipedrive_linked boolean DEFAULT false;

-- Add activity tracking and multiple answers to daily_checkin_logs
ALTER TABLE public.daily_checkin_logs 
ADD COLUMN IF NOT EXISTS expected_daily_revenue numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS activities_scheduled_for_day integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS activities_overdue integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS activities_done integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS activities_not_done_rescheduled integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS activities_not_done_left_behind integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS manager_questions_answers jsonb DEFAULT '[]'::jsonb;

-- Add comment for documentation
COMMENT ON COLUMN public.daily_checkin_settings.manager_questions IS 'Array of questions: [{id, question, required}]';
COMMENT ON COLUMN public.daily_checkin_logs.manager_questions_answers IS 'Array of answers: [{question_id, question, answer}]';
COMMENT ON COLUMN public.daily_checkin_goals.pipedrive_metric_type IS 'Type: activities_done, activities_scheduled, deals_created, deals_moved_stage';
COMMENT ON COLUMN public.daily_checkin_goals.pipedrive_activity_types IS 'Filter by activity types: [call, meeting, email, etc]';