-- Auto-onboarding de webhooks para contas novas.
--
-- Toda conta ativa com API key do Pipedrive precisa dos webhooks registrados
-- (deal/person/organization/note/activity) para o sync em tempo real. O resto
-- do two-way sync (full sync diário, incremental a cada 15min, outbox
-- DB->Pipedrive) já inclui qualquer conta ativa automaticamente — os crons
-- iteram todas as contas e o trigger da outbox é por tabela.
--
-- Este cron chama pipedrive-register-webhooks em modo "todas pendentes" (body
-- vazio): a função registra os webhooks de qualquer conta ativa com API key
-- e pipedrive_webhook_enabled_at NULL. Idempotente. Roda a cada 30min, então
-- uma conta nova é onboardada sozinha em até ~30min, independente de como foi
-- criada (Lovable, admin, direto no banco).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-register-webhooks-auto') THEN
    PERFORM cron.unschedule('pipedrive-register-webhooks-auto');
  END IF;
END $$;

SELECT cron.schedule(
  'pipedrive-register-webhooks-auto',
  '*/30 * * * *',
  $job$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/pipedrive-register-webhooks',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
      )
    ),
    body := '{}'::jsonb
  );
  $job$
);
