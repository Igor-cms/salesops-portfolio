-- Add recurrence columns to tasks table
ALTER TABLE public.tasks
ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS recurrence_pattern TEXT,
ADD COLUMN IF NOT EXISTS recurrence_day INTEGER;

-- Add check constraint for recurrence_pattern
ALTER TABLE public.tasks
ADD CONSTRAINT tasks_recurrence_pattern_check 
CHECK (recurrence_pattern IS NULL OR recurrence_pattern IN (
  'daily_business', 
  'weekly', 
  'biweekly', 
  'monthly', 
  'yearly', 
  'specific_day'
));

-- Add check constraint for recurrence_day
ALTER TABLE public.tasks
ADD CONSTRAINT tasks_recurrence_day_check 
CHECK (recurrence_day IS NULL OR (recurrence_day >= 1 AND recurrence_day <= 31));