-- Recuperação de migrations perdidas por COLISÃO DE VERSÃO.
--
-- Auditoria (2026-07-08): três migrations tinham o mesmo timestamp de outra
-- migration da frente paralela. O Supabase rastreia por versão, então só uma de
-- cada par aplicou e a outra NUNCA rodou. Confirmado no banco que os efeitos
-- abaixo estavam faltando. Esta migration (versão única) restaura tudo de forma
-- idempotente.
--
-- Perdidas:
--   20260522120000_realtime_daily_checkin_logs   (perdeu p/ client_links)
--   20260602120000_add_performer_to_rep_company_assignments (perdeu p/ add_stage_label)
--   20260617220000_drive_meeting_sync            (perdeu p/ auto_onboard_webhooks_cron)
--   + 20260618140000_drive_multi_account (índice composto) também não constava aplicada.

-- ============================================================================
-- 1) DRIVE: cursor incremental + índice de idempotência (composto) + cron horário
-- ============================================================================
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS last_drive_recordings_sync TIMESTAMP WITH TIME ZONE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meeting_notes_drive_file_client
  ON public.meeting_notes(drive_file_id, client_id)
  WHERE drive_file_id IS NOT NULL;

-- Cron best-effort: não derruba a migration se faltar permissão de cron.
DO $$
BEGIN
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions';
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions';
  BEGIN PERFORM cron.unschedule('drive-meeting-sync-hourly'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule(
    'drive-meeting-sync-hourly',
    '15 * * * *',
    $job$
    SELECT net.http_post(
      url:='http://kong:8000/functions/v1/drive-meeting-sync',
      headers:=jsonb_build_object('Content-Type', 'application/json', 'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key')),
      body:='{}'::jsonb
    ) AS request_id;
    $job$
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron drive-meeting-sync nao agendado no migrate: %', SQLERRM;
END $$;

-- ============================================================================
-- 2) rep_company_assignments.performer_user_id (vendedor responsável) + backfill
-- ============================================================================
ALTER TABLE public.rep_company_assignments
  ADD COLUMN IF NOT EXISTS performer_user_id uuid;

UPDATE public.rep_company_assignments rca
SET performer_user_id = m.performer_user_id
FROM public.meetings m
WHERE rca.first_meeting_id = m.id
  AND rca.performer_user_id IS NULL
  AND m.performer_user_id IS NOT NULL;

UPDATE public.rep_company_assignments rca
SET performer_user_id = sub.performer_user_id
FROM (
  SELECT DISTINCT ON (lower(guest_email)) lower(guest_email) AS gemail, performer_user_id
  FROM public.meetings
  WHERE performer_user_id IS NOT NULL AND guest_email IS NOT NULL AND guest_email <> ''
  ORDER BY lower(guest_email), scheduled_at DESC
) sub
WHERE rca.performer_user_id IS NULL AND rca.company_email IS NOT NULL
  AND lower(rca.company_email) = sub.gemail;

UPDATE public.rep_company_assignments rca
SET performer_user_id = sub.performer_user_id
FROM (
  SELECT DISTINCT ON (lower(guest_company)) lower(guest_company) AS gcompany, performer_user_id
  FROM public.meetings
  WHERE performer_user_id IS NOT NULL AND guest_company IS NOT NULL AND guest_company <> ''
  ORDER BY lower(guest_company), scheduled_at DESC
) sub
WHERE rca.performer_user_id IS NULL AND lower(rca.company_name) = sub.gcompany;

UPDATE public.rep_company_assignments
SET performer_user_id = scheduled_by_user_id
WHERE performer_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_rep_company_assignments_performer
  ON public.rep_company_assignments (performer_user_id);

-- ============================================================================
-- 3) Realtime em daily_checkin_logs (refresh imediato do popup de check-in)
-- ============================================================================
ALTER TABLE public.daily_checkin_logs REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_checkin_logs;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN OTHERS THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
