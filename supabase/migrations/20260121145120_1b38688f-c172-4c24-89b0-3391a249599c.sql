-- Drop the existing status check constraint
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_status_check;

-- Add new status check constraint with 'review' included
ALTER TABLE public.tasks ADD CONSTRAINT tasks_status_check 
CHECK (status = ANY (ARRAY['pending'::text, 'in_progress'::text, 'review'::text, 'completed'::text, 'cancelled'::text]));