-- Credencial do Google dedicada à leitura de planilhas (List Building).
--
-- Separada de drive_sync_auth de propósito: aquela é a conta do espelho de
-- documentos (demo@example.com), num projeto do Google Cloud onde a Sheets
-- API está desabilitada e ao qual o time não tem acesso. Esta guarda um cliente
-- OAuth próprio, autorizado por quem de fato tem a planilha — trocar uma não
-- derruba a outra.
--
-- Mesmo desenho da drive_sync_auth: singleton, RLS ligada e nenhuma policy, de
-- modo que só o service_role (edge functions) enxerga o refresh token.
CREATE TABLE IF NOT EXISTS public.sheets_sync_auth (
  -- Singleton: uma instalação, uma conta de planilhas.
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  google_email text,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  scopes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.sheets_sync_auth IS
  'Credencial do Google usada para ler a planilha de rotação de leads. Só service_role acessa.';

ALTER TABLE public.sheets_sync_auth ENABLE ROW LEVEL SECURITY;
-- Sem policies de propósito: RLS ligada e nenhuma policy = nada passa pelo
-- client. O service_role ignora RLS e é quem usa.

GRANT ALL ON public.sheets_sync_auth TO service_role;
