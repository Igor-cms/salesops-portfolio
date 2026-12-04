-- Rule: approved users are automatically active.
-- A user only becomes inactive via explicit deactivation (the "Inativar" button).
--
-- Implementation:
--   1. Backfill: any approved user without an explicit 'false'/0/no in is_active
--      gets is_active = 'true' (covers Igor Campos and any other approved user
--      whose is_active was left null).
--   2. Trigger: on INSERT or whenever is_approved transitions to true, set
--      is_active = 'true' automatically. The trigger does NOT touch is_active
--      when is_approved is already true (so manual deactivations are preserved).
--
-- The is_active column is TEXT (legacy), with 'false'/'0'/'no' meaning inactive
-- and everything else (including null) treated as active by the app.

-- ---------------------------------------------------------------
-- 1. Backfill
-- ---------------------------------------------------------------

UPDATE public.profiles
SET is_active = 'true'
WHERE is_approved = true
  AND (is_active IS NULL OR LOWER(is_active) NOT IN ('false', '0', 'no'));

-- Belt-and-suspenders fix for Igor Campos in case backfill above didn't apply
UPDATE public.profiles
SET is_active = 'true'
WHERE email = 'demo-user-3@example.com'
  AND (is_active IS NULL OR LOWER(is_active) NOT IN ('false', '0', 'no'));

-- ---------------------------------------------------------------
-- 2. Trigger: auto-activate on approval
-- ---------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_active_on_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_approved = true THEN
      NEW.is_active := 'true';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Only fires on the transition from non-true to true.
    -- Once approved, manual deactivations via the button are respected.
    IF NEW.is_approved = true AND (OLD.is_approved IS DISTINCT FROM true) THEN
      NEW.is_active := 'true';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_active_on_approval ON public.profiles;

CREATE TRIGGER trg_set_active_on_approval
BEFORE INSERT OR UPDATE OF is_approved ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.set_active_on_approval();
