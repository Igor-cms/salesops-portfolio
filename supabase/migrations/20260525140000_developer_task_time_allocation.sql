-- Time allocation for developer check-in tasks: planned start/end per task.
-- Stored on the task template; the per-day snapshot carries the same values
-- inside the priorities / checkout_custom_goals_achieved JSON arrays.
ALTER TABLE public.developer_checkin_tasks
  ADD COLUMN IF NOT EXISTS start_time time,
  ADD COLUMN IF NOT EXISTS end_time time;
