-- Add checkin_enabled column to control which clients a user should check-in for
ALTER TABLE daily_checkin_settings 
ADD COLUMN IF NOT EXISTS checkin_enabled boolean DEFAULT true;

-- Add comment for documentation
COMMENT ON COLUMN daily_checkin_settings.checkin_enabled IS 'Controls whether the user should receive check-in notifications for this client';