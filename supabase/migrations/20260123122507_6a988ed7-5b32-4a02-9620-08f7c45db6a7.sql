-- Add calendar_email column to google_calendar_tokens
-- This allows users to have a different email for calendar invites than their login email
ALTER TABLE public.google_calendar_tokens 
ADD COLUMN IF NOT EXISTS calendar_email text;

COMMENT ON COLUMN public.google_calendar_tokens.calendar_email IS 
'Email alternativo para receber convites de calendário. Se null, usa o email do profile.';