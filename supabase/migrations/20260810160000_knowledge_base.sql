-- Knowledge Base: catálogo de material de estudo lido de um Drive próprio.
--
-- Direção de leitura: Drive -> plataforma. O Drive continua sendo onde o
-- material vive e é organizado; aqui fica só o catálogo (metadados), para a
-- plataforma poder listar, buscar e filtrar sem baixar nada.
--
-- Segundo Drive, de outra conta que não a do espelho de RH. Por isso credencial
-- própria: drive_sync_auth é singleton por construção, e conectar a KB nela
-- sobrescreveria a credencial do RH, derrubando o espelho de documentos em
-- silêncio.

-- ---------------------------------------------------------------------------
-- 1. Credencial do Google da Knowledge Base
-- ---------------------------------------------------------------------------
-- Mesmo desenho de drive_sync_auth (migration 20260810120000): uma instalação,
-- uma conta. RLS ligada e NENHUMA policy — o refresh token não pode ser lido
-- pelo navegador de ninguém, nem do owner. Quem usa é o service_role, que
-- ignora RLS.
--
-- O privilégio de anon/authenticated é revogado logo em seguida, na migration
-- 20260810170000: o Supabase concede acesso a toda tabela nova do schema public
-- por ALTER DEFAULT PRIVILEGES, então não bastava "não dar GRANT" aqui.
CREATE TABLE IF NOT EXISTS public.kb_drive_auth (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  google_email text,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  scopes text,
  -- Última varredura concluída, para a tela dizer se o catálogo está fresco.
  last_sync_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.kb_drive_auth IS
  'Credencial do Google da Knowledge Base. Só service_role acessa.';

ALTER TABLE public.kb_drive_auth ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.kb_drive_auth TO service_role;

-- ---------------------------------------------------------------------------
-- 2. O catálogo
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Chave de idempotência: rodar o sync de novo atualiza em vez de duplicar.
  drive_file_id text NOT NULL UNIQUE,
  name text NOT NULL,
  -- Subpasta de primeiro nível. Nulo = arquivo solto na raiz da pasta.
  categoria text,
  mime_type text,
  size_bytes bigint,
  -- Link do visualizador do Drive; é por ele que o arquivo abre.
  web_view_link text,
  modified_at timestamptz,
  -- Preenchido só quando o arquivo entrou pela plataforma. Como qualquer
  -- pessoa interna pode adicionar, saber a origem é o que evita a base virar
  -- depósito anônimo — no Drive todos aparecem como sendo da conta dona.
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.knowledge_files IS
  'Catálogo da Knowledge Base, espelho dos metadados da pasta no Drive.';

CREATE INDEX IF NOT EXISTS idx_knowledge_files_categoria
  ON public.knowledge_files (categoria, name);

ALTER TABLE public.knowledge_files ENABLE ROW LEVEL SECURITY;

-- Material interno, aberto a todo usuário autenticado. Contas de portal de
-- cliente não chegam aqui: são redirecionadas para /painel antes de qualquer
-- rota interna (src/App.tsx).
CREATE POLICY "Internos leem a knowledge base"
  ON public.knowledge_files FOR SELECT TO authenticated
  USING (true);

-- Qualquer pessoa interna adiciona e remove — decisão de produto, para a base
-- ser colaborativa. A autoria de quem subiu fica em uploaded_by.
CREATE POLICY "Internos adicionam material"
  ON public.knowledge_files FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY "Internos removem material"
  ON public.knowledge_files FOR DELETE TO authenticated
  USING (true);

GRANT SELECT, INSERT, DELETE ON public.knowledge_files TO authenticated;
GRANT ALL ON public.knowledge_files TO service_role;

CREATE TRIGGER knowledge_files_updated_at
BEFORE UPDATE ON public.knowledge_files
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Varredura de meia em meia hora
-- ---------------------------------------------------------------------------
-- Bem mais espaçado que o espelho de RH (10 min): material de estudo não tem
-- a urgência de um comprovante de pagamento, e a varredura lê a pasta inteira.
DO $$
BEGIN
  PERFORM cron.unschedule('kb-drive-sync');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'kb-drive-sync',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/kb-drive-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
