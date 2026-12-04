-- Add column for additional guests emails
ALTER TABLE public.meetings 
ADD COLUMN additional_guests text[] DEFAULT '{}';