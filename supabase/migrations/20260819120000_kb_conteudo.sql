-- Knowledge Base deixa de ser só catálogo: passa a guardar o TEXTO.
--
-- Antes `knowledge_files` tinha só nome/tipo/link — servia para a pessoa abrir
-- o arquivo no Drive, mas não servia para a IA escrever copy: injetar nome de
-- arquivo num prompt é isca de alucinação, não conhecimento.
--
-- Os 41 arquivos são markdown puro (0,48 MB no total), então dá para guardar o
-- conteúdo inteiro aqui e recortar na hora de usar.
--
-- O nome do arquivo carrega DUAS informações que o catálogo jogava fora:
--   KB-01-Talk-Tracks-Summit.md  ->  tema 01-talk-tracks, conta Summit
--   BASE-01-Talk-Tracks-MODELO.md ->  modelo (não é de conta nenhuma)
-- É isso que permite dar à IA só o material da conta certa.

ALTER TABLE public.knowledge_files
  ADD COLUMN IF NOT EXISTS content_text text,
  ADD COLUMN IF NOT EXISTS content_chars integer,
  ADD COLUMN IF NOT EXISTS content_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS topic text,
  ADD COLUMN IF NOT EXISTS is_template boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS knowledge_files_client_topic_idx
  ON public.knowledge_files (client_id, topic);

-- Classificação a partir do nome. Roda no backfill e a cada sync (a função
-- kb-drive-sync chama o mesmo SQL via trigger abaixo).
CREATE OR REPLACE FUNCTION public.kb_classificar_arquivo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  n text := coalesce(NEW.name, '');
BEGIN
  -- BASE-*/MODELO = gabarito de conta nova, não material de nenhuma conta.
  NEW.is_template := (n ~* '^BASE-' OR n ~* 'MODELO');

  -- Tema: o prefixo numérico padroniza o assunto (00 perfil, 01 talk tracks…).
  NEW.topic := lower(coalesce((regexp_match(n, '^(?:KB|BASE)-(\d{2})'))[1], ''));
  IF NEW.topic = '' THEN NEW.topic := NULL; END IF;

  -- Conta: casa o nome do cliente que aparece no arquivo. Summit aparece
  -- como "Summit" (sem apóstrofo) nos nomes de arquivo.
  NEW.client_id := (
    SELECT c.id FROM public.clients c
    WHERE NOT NEW.is_template
      AND (
        n ILIKE '%' || c.name || '%'
        OR (c.name ILIKE 'father%' AND n ILIKE '%Summit%')
      )
    ORDER BY length(c.name) DESC
    LIMIT 1
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS kb_classificar_arquivo_trg ON public.knowledge_files;
CREATE TRIGGER kb_classificar_arquivo_trg
  BEFORE INSERT OR UPDATE OF name ON public.knowledge_files
  FOR EACH ROW EXECUTE FUNCTION public.kb_classificar_arquivo();

-- Backfill dos 41 já catalogados (dispara a trigger).
UPDATE public.knowledge_files SET name = name;

-- Extração roda logo depois do catálogo: o sync descobre o que mudou no Drive,
-- a extração baixa o texto do que mudou. Meia hora de defasagem no máximo.
SELECT cron.unschedule('kb-extract-content')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'kb-extract-content');

SELECT cron.schedule(
  'kb-extract-content',
  '5,35 * * * *',
  $$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/kb-extract-content',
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
