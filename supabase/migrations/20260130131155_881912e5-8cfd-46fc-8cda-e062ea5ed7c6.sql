-- Add pipedrive_deal_id column to meetings table for manual deal linking
ALTER TABLE public.meetings 
ADD COLUMN pipedrive_deal_id text;