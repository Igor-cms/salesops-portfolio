-- Notas de reunião que o Drive tem mas o sistema não conseguiu associar.
--
-- O drive-meeting-sync descobre a conta procurando o nome dela dentro do título
-- do evento (é o que o Gemini usa para nomear o arquivo). Quando ninguém digita
-- o nome da conta no título, a nota é descartada — e hoje isso acontece em
-- silêncio: o motivo só existe no retorno da função, que roda em cron e ninguém
-- lê. Resultado: a nota simplesmente não aparece no sistema e nunca se descobre
-- por quê.
--
-- Esta tabela é a memória desses descartes, para a tela poder dizer "3 notas no
-- Drive não foram associadas a nenhuma conta" e alguém agir (renomear o evento
-- ou criar a nota à mão). Guarda só metadado do arquivo, nunca o conteúdo.
CREATE TABLE IF NOT EXISTS public.drive_notes_unmatched (
  -- Um arquivo, uma linha: o sync roda repetidamente sobre a mesma janela.
  drive_file_id text PRIMARY KEY,
  file_name text NOT NULL,
  parsed_title text,
  occurred_at timestamptz,
  reason text NOT NULL,
  drive_email text,
  web_view_link text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  -- Preenchido quando alguém resolve (renomeou o evento, ou decidiu ignorar).
  dismissed_at timestamptz
);

COMMENT ON TABLE public.drive_notes_unmatched IS
  'Notas do Gemini no Drive que o sync não conseguiu associar a uma conta. Só metadado, sem conteúdo.';

CREATE INDEX IF NOT EXISTS idx_drive_notes_unmatched_pendentes
  ON public.drive_notes_unmatched (last_seen_at DESC)
  WHERE dismissed_at IS NULL;

ALTER TABLE public.drive_notes_unmatched ENABLE ROW LEVEL SECURITY;

-- Leitura para quem já está aprovado na plataforma: é um aviso operacional,
-- não há nada sensível aqui. A escrita fica com o service_role (a edge function).
DROP POLICY IF EXISTS "Approved users can view unmatched drive notes" ON public.drive_notes_unmatched;
CREATE POLICY "Approved users can view unmatched drive notes"
  ON public.drive_notes_unmatched
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.is_approved_user(auth.uid()));

-- Dispensar o aviso é ação de quem usa a tela, então precisa passar pelo client.
DROP POLICY IF EXISTS "Approved users can dismiss unmatched drive notes" ON public.drive_notes_unmatched;
CREATE POLICY "Approved users can dismiss unmatched drive notes"
  ON public.drive_notes_unmatched
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.is_approved_user(auth.uid()))
  WITH CHECK (auth.uid() IS NOT NULL AND public.is_approved_user(auth.uid()));

GRANT ALL ON public.drive_notes_unmatched TO service_role;
