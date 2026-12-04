-- Copiloto de Vendas — vínculo explícito usuário da plataforma ↔ usuário do
-- Pipedrive, por cliente. Necessário porque o e-mail da plataforma
-- (ex.: demo-user-1@example.com) costuma diferir do e-mail do seat no Pipedrive do
-- cliente (ex.: demo-user-4@example.com), então match por e-mail
-- não resolve a fila por owner. Fallback do app continua sendo e-mail.

CREATE TABLE IF NOT EXISTS public.pipedrive_user_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pipedrive_user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, user_id)
);

ALTER TABLE public.pipedrive_user_links ENABLE ROW LEVEL SECURITY;

-- Equipe com acesso ao cliente lê; só manager gerencia.
CREATE POLICY "pipedrive_user_links_select_staff"
  ON public.pipedrive_user_links FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));
CREATE POLICY "pipedrive_user_links_manage_manager"
  ON public.pipedrive_user_links FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND public.has_role(auth.uid(), 'manager'::app_role));

DO $do$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS deny_external_client_pipedrive_user_links ON public.pipedrive_user_links';
  EXECUTE 'CREATE POLICY deny_external_client_pipedrive_user_links ON public.pipedrive_user_links AS RESTRICTIVE FOR ALL USING (NOT public.is_external_client(auth.uid())) WITH CHECK (NOT public.is_external_client(auth.uid()))';
END
$do$;
