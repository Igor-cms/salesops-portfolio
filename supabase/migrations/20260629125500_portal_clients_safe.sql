-- Painel da Conta — proteger a tabela clients do cliente externo.
--
-- clients guarda segredos (pipedrive_api_key, google_calendar_*_token). RLS é
-- por LINHA, não por COLUNA, e o role 'authenticated' é compartilhado entre
-- equipe e cliente, então não dá para esconder colunas via GRANT. Solução:
--   1) negar ao cliente externo o acesso direto à tabela clients;
--   2) expor só as colunas seguras via função SECURITY DEFINER que o portal usa.

-- 1) Deny restritivo na tabela base.
CREATE POLICY "deny_external_client_clients" ON public.clients
  AS RESTRICTIVE FOR ALL
  USING (NOT public.is_external_client(auth.uid()))
  WITH CHECK (NOT public.is_external_client(auth.uid()));

-- 2) Lista segura de clientes acessíveis ao usuário (sem segredos).
CREATE OR REPLACE FUNCTION public.portal_list_clients()
RETURNS TABLE (
  id uuid,
  name text,
  country text,
  currency text,
  logo_url text,
  is_active boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.name, c.country, c.currency, c.logo_url, c.is_active
  FROM public.clients c
  WHERE public.has_client_access(auth.uid(), c.id)
    AND c.is_active = true
  ORDER BY c.name
$$;

GRANT EXECUTE ON FUNCTION public.portal_list_clients() TO authenticated;
