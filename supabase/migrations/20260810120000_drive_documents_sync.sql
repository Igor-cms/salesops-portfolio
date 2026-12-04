-- Espelho dos documentos de RH no Google Drive.
--
-- Direção única: plataforma -> Drive. O que entra em financial_documents é
-- copiado para a pasta correspondente no Drive. O Drive não devolve nada:
-- editar um arquivo lá não muda nada aqui, e apagar lá não apaga aqui.
--
-- Por que FILA e não chamada direta no momento do upload: hoje quatro telas
-- criam documento (ficha do funcionário, comprovante na aba Pagamentos, nota
-- fiscal enviada pela própria pessoa e o diálogo de upload do Financeiro).
-- Pendurar a chamada em cada uma garante que a quinta nasce sem espelho. E o
-- Drive fora do ar não pode derrubar o upload na plataforma — com fila, o
-- worker tenta de novo sozinho.
--
-- Mesmo desenho da outbox do Pipedrive (migration 20260611120000), que já
-- resolve saída-para-API-externa neste projeto.

-- ---------------------------------------------------------------------------
-- 1. De volta do Drive: qual arquivo de lá corresponde a esta linha
-- ---------------------------------------------------------------------------
ALTER TABLE public.financial_documents
  ADD COLUMN IF NOT EXISTS drive_file_id text;

COMMENT ON COLUMN public.financial_documents.drive_file_id IS
  'ID do arquivo espelhado no Google Drive. Nulo = ainda não subiu ou não se aplica.';

-- ---------------------------------------------------------------------------
-- 2. Autorização do Google, uma linha só
-- ---------------------------------------------------------------------------
-- Tabela separada de google_calendar_tokens de propósito: aquela é por usuário
-- e serve ao calendário; esta é da INSTALAÇÃO, usada por um worker que roda no
-- cron, sem usuário logado para consultar.
--
-- Sem GRANT para authenticated: refresh token não pode ser lido pelo navegador
-- de ninguém, nem do owner. Só o service_role (edge functions) enxerga.
CREATE TABLE IF NOT EXISTS public.drive_sync_auth (
  -- Singleton: uma instalação, uma conta do Drive.
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  google_email text,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  scopes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.drive_sync_auth IS
  'Credencial do Google usada pelo espelho de documentos. Só service_role acessa.';

ALTER TABLE public.drive_sync_auth ENABLE ROW LEVEL SECURITY;
-- Sem policies de propósito: RLS ligada e nenhuma policy = nada passa pelo
-- client. O service_role ignora RLS e é quem usa.

GRANT ALL ON public.drive_sync_auth TO service_role;

-- ---------------------------------------------------------------------------
-- 3. A fila
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.drive_document_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.financial_documents(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',  -- pending | done | error | skipped
  attempts integer NOT NULL DEFAULT 0,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  -- Um documento ocupa uma vaga só. Substituir o arquivo reabre a MESMA linha
  -- (ver trigger), em vez de empilhar uma segunda tentativa para o mesmo doc.
  UNIQUE (document_id)
);

COMMENT ON TABLE public.drive_document_outbox IS
  'Fila de documentos a espelhar no Drive. Processada por drive-documents-push.';

CREATE INDEX IF NOT EXISTS idx_drive_outbox_pending
  ON public.drive_document_outbox (status, created_at)
  WHERE status IN ('pending', 'error');

ALTER TABLE public.drive_document_outbox ENABLE ROW LEVEL SECURITY;

-- O Financeiro precisa enxergar o que falhou; ninguém mais tem o que fazer aqui.
CREATE POLICY "Owners read drive outbox"
  ON public.drive_document_outbox FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));

GRANT SELECT ON public.drive_document_outbox TO authenticated;
GRANT ALL ON public.drive_document_outbox TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Trigger: o que entra na fila
-- ---------------------------------------------------------------------------
-- Só os três tipos que têm pasta no Drive. 'invoice', 'recibo' e 'outros'
-- ficam de fora: não existe destino para eles, e criar pasta por conta própria
-- bagunçaria um Drive que é organizado à mão.
--
-- Documento em LINK (external_url, sem file_path) também fica de fora — não há
-- arquivo para copiar, e um atalho solto na pasta só atrapalharia quem procura.
CREATE OR REPLACE FUNCTION public.enqueue_drive_document()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.type NOT IN ('contrato_trabalho', 'nota_fiscal', 'comprovante_pagamento') THEN
    RETURN NEW;
  END IF;
  IF NEW.file_path IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.drive_document_outbox (document_id, status)
  VALUES (NEW.id, 'pending')
  ON CONFLICT (document_id) DO UPDATE
    -- Arquivo substituído: a linha volta para a fila zerada, e o worker
    -- sobrescreve o arquivo lá em vez de criar um segundo.
    SET status = 'pending',
        attempts = 0,
        error_message = NULL,
        processed_at = NULL,
        created_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS financial_documents_to_drive ON public.financial_documents;
CREATE TRIGGER financial_documents_to_drive
AFTER INSERT OR UPDATE OF file_path ON public.financial_documents
FOR EACH ROW EXECUTE FUNCTION public.enqueue_drive_document();

-- ---------------------------------------------------------------------------
-- 5. Worker de 10 em 10 minutos
-- ---------------------------------------------------------------------------
-- Não é tempo real de propósito: documento de RH não tem pressa, e um intervalo
-- folgado mantém o consumo de cota da API do Drive perto de zero.
DO $$
BEGIN
  PERFORM cron.unschedule('drive-documents-push');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'drive-documents-push',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/drive-documents-push',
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
