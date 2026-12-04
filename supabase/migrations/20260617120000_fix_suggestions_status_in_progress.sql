-- Fix: changing a suggestion's status to "Em Processo" (in_progress) failed
-- because the production suggestions_status_check constraint did not include
-- 'in_progress'. The original table (20251211092629) only allowed
-- ('pending','done','future','rejected'); a later migration (20260317133220)
-- added 'in_progress' but used a bare DROP CONSTRAINT (no IF EXISTS), so it
-- could fail to apply cleanly. This re-applies the correct constraint
-- idempotently.
ALTER TABLE public.suggestions DROP CONSTRAINT IF EXISTS suggestions_status_check;
ALTER TABLE public.suggestions ADD CONSTRAINT suggestions_status_check
  CHECK (status IN ('pending', 'in_progress', 'done', 'future', 'rejected'));
