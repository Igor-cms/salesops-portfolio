
CREATE OR REPLACE FUNCTION public.auto_activate_on_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  -- Only auto-activate on the transition to approved (or insert as approved).
  -- Never override a manual is_active change.
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_approved = true
       AND (NEW.is_active IS NULL OR lower(trim(NEW.is_active)) IN ('', 'false', '0', 'no')) THEN
      NEW.is_active := 'true';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_approved = true
       AND COALESCE(OLD.is_approved, false) = false
       AND (NEW.is_active IS NULL OR lower(trim(NEW.is_active)) IN ('', 'false', '0', 'no')) THEN
      NEW.is_active := 'true';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_activate_on_approval ON public.profiles;
CREATE TRIGGER trg_auto_activate_on_approval
BEFORE INSERT OR UPDATE OF is_approved, is_active ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.auto_activate_on_approval();
