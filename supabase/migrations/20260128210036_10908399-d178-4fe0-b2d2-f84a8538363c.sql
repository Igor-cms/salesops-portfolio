-- Add pipedrive_activity_id to meetings table to track the associated Pipedrive activity
ALTER TABLE meetings 
ADD COLUMN pipedrive_activity_id TEXT;