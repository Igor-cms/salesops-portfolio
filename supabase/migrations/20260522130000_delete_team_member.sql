-- Função para apagar um membro da equipe (usuário) de forma completa.
-- SECURITY DEFINER para conseguir remover de auth.users e tabelas relacionadas,
-- com checagens de permissão internas (apenas manager/owner/developer).
CREATE OR REPLACE FUNCTION public.delete_team_member(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $func$
BEGIN
  -- Apenas gestores podem apagar usuários
  IF NOT (public.has_role(auth.uid(), 'owner'::app_role)
       OR public.has_role(auth.uid(), 'manager'::app_role)
       OR public.has_role(auth.uid(), 'developer'::app_role)) THEN
    RAISE EXCEPTION 'Sem permissao para apagar usuarios';
  END IF;

  -- Não permitir apagar a si mesmo
  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Voce nao pode apagar a si mesmo';
  END IF;

  -- Não permitir apagar um owner
  IF public.has_role(target_user_id, 'owner'::app_role) THEN
    RAISE EXCEPTION 'Nao e possivel apagar um owner';
  END IF;

  -- Evita bloqueio de FK (client_links.created_by referencia auth.users com NO ACTION)
  UPDATE public.client_links SET created_by = NULL WHERE created_by = target_user_id;

  -- Remove vínculos do usuário
  DELETE FROM public.user_roles WHERE user_id = target_user_id;
  DELETE FROM public.client_user_assignments WHERE user_id = target_user_id;
  -- profiles tem cascata para google_calendar_tokens (FK ON DELETE CASCADE)
  DELETE FROM public.profiles WHERE id = target_user_id;
  -- Remove o usuário de autenticação (cascata para auth.sessions, identities, etc.)
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$func$;

REVOKE ALL ON FUNCTION public.delete_team_member(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.delete_team_member(uuid) TO authenticated;
