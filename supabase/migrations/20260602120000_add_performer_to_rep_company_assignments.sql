-- Add performer_user_id (VENDEDOR RESPONSÁVEL) to rep_company_assignments.
--
-- Historically this table only tracked scheduled_by_user_id (the AGENDADOR / booker),
-- which caused check_company_conflict to validate the wrong person: when Demo Person books a
-- meeting for Alex, the company conflict-of-interest belongs to Alex (the seller who
-- runs the meeting), not Demo Person. This mirrors the same column semantics already present in
-- the `meetings` table:
--   performer_user_id   = vendedor que executa a reunião (responsável)
--   scheduled_by_user_id = quem criou/agendou o registro (booker)
--
-- This migration is purely ADDITIVE and idempotent. It does NOT drop scheduled_by_user_id,
-- which is preserved as the historical booker for audit purposes.

-- 1. Add the column. Kept NULLABLE on purpose: the calendar-import path can create rows
--    with no scheduler (when importing from a client calendar), so a NOT NULL constraint
--    would break that flow.
ALTER TABLE public.rep_company_assignments
  ADD COLUMN IF NOT EXISTS performer_user_id uuid;

-- 2. Backfill performer_user_id in priority order (each pass only touches rows still NULL).

-- 2a. Most accurate: from the meeting that originated the assignment.
UPDATE public.rep_company_assignments rca
SET performer_user_id = m.performer_user_id
FROM public.meetings m
WHERE rca.first_meeting_id = m.id
  AND rca.performer_user_id IS NULL
  AND m.performer_user_id IS NOT NULL;

-- 2b. Fallback by company_email: pick the most recent meeting for that email that has a performer.
UPDATE public.rep_company_assignments rca
SET performer_user_id = sub.performer_user_id
FROM (
  SELECT DISTINCT ON (lower(guest_email))
         lower(guest_email) AS gemail,
         performer_user_id
  FROM public.meetings
  WHERE performer_user_id IS NOT NULL
    AND guest_email IS NOT NULL
    AND guest_email <> ''
  ORDER BY lower(guest_email), scheduled_at DESC
) sub
WHERE rca.performer_user_id IS NULL
  AND rca.company_email IS NOT NULL
  AND lower(rca.company_email) = sub.gemail;

-- 2c. Fallback by company_name: pick the most recent meeting for that company that has a performer.
UPDATE public.rep_company_assignments rca
SET performer_user_id = sub.performer_user_id
FROM (
  SELECT DISTINCT ON (lower(guest_company))
         lower(guest_company) AS gcompany,
         performer_user_id
  FROM public.meetings
  WHERE performer_user_id IS NOT NULL
    AND guest_company IS NOT NULL
    AND guest_company <> ''
  ORDER BY lower(guest_company), scheduled_at DESC
) sub
WHERE rca.performer_user_id IS NULL
  AND lower(rca.company_name) = sub.gcompany;

-- 2d. Final fallback for legacy rows with no matching meeting: assume the booker was also
--     the performer. This guarantees no existing row is left without a responsible seller.
UPDATE public.rep_company_assignments
SET performer_user_id = scheduled_by_user_id
WHERE performer_user_id IS NULL;

-- 3. Index for the conflict-check lookup path (.eq('performer_user_id', ...)).
CREATE INDEX IF NOT EXISTS idx_rep_company_assignments_performer
  ON public.rep_company_assignments (performer_user_id);

COMMENT ON COLUMN public.rep_company_assignments.performer_user_id
  IS 'Vendedor responsável (performer) pela empresa. Usado pela checagem de conflito de empresa. scheduled_by_user_id permanece como o agendador histórico.';
