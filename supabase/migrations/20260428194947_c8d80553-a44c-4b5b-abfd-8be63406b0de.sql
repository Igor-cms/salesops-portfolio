
-- 1) Garantir que has_role considere owner como manager (e developer como manager),
-- espelhando exatamente o que o frontend já faz (isManager = manager || owner || developer).
-- Isso preserva todo o comportamento existente das RLS policies que checam 'manager'.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND (
        role = _role
        OR (
          _role = 'manager'::app_role
          AND role IN ('owner'::app_role, 'developer'::app_role)
        )
      )
  )
$$;

-- 2) Remover a role 'manager' do Demo User (mantém apenas 'owner').
DELETE FROM public.user_roles
WHERE role = 'manager'::app_role
  AND user_id IN (SELECT id FROM public.profiles WHERE email = 'demo-user-1@example.com');

-- 3) Ativar Igor Campos (is_active está NULL).
UPDATE public.profiles
SET is_active = 'true'
WHERE email = 'demo-user-3@example.com';

-- 4) Garantir que todo usuário aprovado fique automaticamente ativo:
-- 4a) Backfill: aprovados com is_active null/false/'' viram 'true'.
UPDATE public.profiles
SET is_active = 'true'
WHERE is_approved = true
  AND (is_active IS NULL OR lower(trim(is_active)) IN ('', 'false', '0', 'no'));

-- 4b) Trigger: ao aprovar (is_approved -> true) ou inserir aprovado, força is_active='true'.
CREATE OR REPLACE FUNCTION public.auto_activate_on_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.is_approved = true THEN
    IF NEW.is_active IS NULL OR lower(trim(NEW.is_active)) IN ('', 'false', '0', 'no') THEN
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
