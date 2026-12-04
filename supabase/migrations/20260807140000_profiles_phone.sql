-- Telefone como atributo da própria conta, preenchido opcionalmente no cadastro.
--
-- Convive com contract_drafts.telefone, que é o campo do Financeiro. Os dois
-- existem de propósito: aqui é o número que a pessoa informou de si; lá é a
-- correção que o admin faz quando o cadastro está errado ou vazio. Na hora de
-- montar o link do WhatsApp, o do Financeiro tem precedência — é o que foi
-- conferido por quem cobra.
alter table public.profiles
  add column if not exists phone text;

comment on column public.profiles.phone is
  'Telefone informado pela pessoa no cadastro. Opcional. Texto livre; normalizado na aplicação.';

-- Leva o telefone do metadata do sign-up para o perfil. Reescreve a função
-- inteira porque CREATE OR REPLACE não aceita alteração parcial; o restante do
-- corpo é idêntico ao da migration 20260428111536.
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
