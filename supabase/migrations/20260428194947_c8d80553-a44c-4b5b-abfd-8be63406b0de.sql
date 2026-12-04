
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
SET is_active = true
WHERE email = 'demo-user-3@example.com'
  AND is_active IS DISTINCT FROM false;

-- 4) Garantir que usuários aprovados sem desativação explícita fiquem ativos.
-- 4a) Backfill: aprovados com is_active nulo viram true; false explícito é mantido.
UPDATE public.profiles
SET is_active = true
WHERE is_approved = true
  AND is_active IS NULL;

-- 4b) Trigger: ao inserir ou aprovar, ativa a conta sem reativar desativações posteriores.
CREATE OR REPLACE FUNCTION public.auto_activate_on_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_approved = true THEN
      NEW.is_active := true;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_approved = true AND OLD.is_approved IS DISTINCT FROM true THEN
      NEW.is_active := true;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_activate_on_approval ON public.profiles;
CREATE TRIGGER trg_auto_activate_on_approval
BEFORE INSERT OR UPDATE OF is_approved, is_active ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.auto_activate_on_approval();
