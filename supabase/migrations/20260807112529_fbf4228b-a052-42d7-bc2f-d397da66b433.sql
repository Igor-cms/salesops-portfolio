alter table public.contract_drafts
  add column if not exists estagio jsonb;

comment on column public.contract_drafts.estagio is
  'Campos do Termo de Compromisso de Estágio. Nulo quando o vínculo é PJ.';

alter table public.contract_drafts
  add column if not exists telefone text;

comment on column public.contract_drafts.telefone is
  'Telefone/WhatsApp da pessoa. Texto livre; normalizado na aplicação.';

alter table public.profiles
  add column if not exists phone text;

comment on column public.profiles.phone is
  'Telefone informado pela pessoa no cadastro. Opcional.';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invited_role app_role;
  invite_full_name text;
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, is_approved)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)),
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    false
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT pi.intended_role, pi.full_name INTO invited_role, invite_full_name
  FROM public.pending_invites pi
  WHERE lower(pi.email) = lower(NEW.email)
  LIMIT 1;

  IF invited_role IS NOT NULL THEN
    UPDATE public.profiles
    SET is_approved = true,
        approved_at = now(),
        full_name = COALESCE(invite_full_name, full_name)
    WHERE id = NEW.id;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, invited_role)
    ON CONFLICT (user_id, role) DO NOTHING;

    DELETE FROM public.pending_invites WHERE lower(email) = lower(NEW.email);
  END IF;

  RETURN NEW;
END;
$$;