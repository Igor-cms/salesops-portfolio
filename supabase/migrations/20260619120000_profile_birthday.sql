-- Add a day/month-only birthday field (DD/MM, no year) to user profiles.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS birthday text;

-- Enforce the DD/MM format (or NULL when empty).
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_birthday_ddmm_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_birthday_ddmm_check
  CHECK (
    birthday IS NULL
    OR birthday ~ '^(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])$'
  );

COMMENT ON COLUMN public.profiles.birthday IS 'Birthday as day/month only, format DD/MM (no year).';
