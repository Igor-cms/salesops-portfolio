-- Fase 2: ingestão automática de gravações/transcrições do Google Meet (Drive).
--
-- O Meet salva a nota/transcrição no Drive da conta conectada do cliente
-- (clients.google_calendar_*). Um cron horário chama a edge function
-- drive-meeting-sync, que casa cada nota do Gemini com a reunião e cria uma
-- meeting_notes (source = google_meet) — reaproveitando o motor da Fase 1.
--
-- IMPORTANTE: a coluna `last_drive_recordings_sync` é o essencial e precisa
-- aplicar SEMPRE. O agendamento do cron é best-effort — se o ambiente de
-- migração não tiver permissão para cron.schedule, apenas registra um aviso,
-- sem derrubar a migration (e sem deixar a coluna de fora).

-- Cursor incremental por cliente (última varredura do Drive)
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS last_drive_recordings_sync TIMESTAMP WITH TIME ZONE;

-- Idempotência: cada arquivo do Drive vira no máximo uma nota.
CREATE UNIQUE INDEX IF NOT EXISTS uq_meeting_notes_drive_file_id
  ON public.meeting_notes(drive_file_id)
  WHERE drive_file_id IS NOT NULL;

-- Faz o PostgREST recarregar o schema (enxergar a coluna nova imediatamente).
NOTIFY pgrst, 'reload schema';

-- Cron horário (best-effort) — mesmo padrão do sync do Pipedrive (pg_cron + pg_net).
DO $$
BEGIN
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions';
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions';

  BEGIN
    PERFORM cron.unschedule('drive-meeting-sync-hourly');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  PERFORM cron.schedule(
    'drive-meeting-sync-hourly',
    '15 * * * *',
    $job$
    SELECT net.http_post(
      url:='http://kong:8000/functions/v1/drive-meeting-sync',
      headers:=jsonb_build_object('Content-Type', 'application/json', 'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key')),
      body:='{}'::jsonb
    );
    $job$
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron do drive-meeting-sync não agendado no migrate (agende manualmente se necessário): %', SQLERRM;
END $$;
