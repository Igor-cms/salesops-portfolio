-- Add selected_funnel_stages column to daily_checkin_logs
ALTER TABLE public.daily_checkin_logs 
ADD COLUMN selected_funnel_stages jsonb DEFAULT '[]'::jsonb;