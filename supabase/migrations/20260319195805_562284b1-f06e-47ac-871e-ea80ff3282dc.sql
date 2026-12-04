
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at timestamptz DEFAULT NULL;

-- Backfill: set completed_at = updated_at for already completed tasks
UPDATE public.tasks SET completed_at = updated_at WHERE status = 'completed' AND completed_at IS NULL;
