-- Add calendar connection support for clients (roasteries)
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_calendar_email text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_calendar_access_token text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_calendar_refresh_token text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_calendar_expires_at timestamp with time zone;