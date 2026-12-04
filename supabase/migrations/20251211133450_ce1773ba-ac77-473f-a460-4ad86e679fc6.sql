-- Add check constraint for meeting status values
ALTER TABLE public.meetings DROP CONSTRAINT IF EXISTS meetings_status_check;
ALTER TABLE public.meetings ADD CONSTRAINT meetings_status_check 
  CHECK (status IN ('scheduled', 'completed', 'no_show', 'cancelled', 'rescheduled'));