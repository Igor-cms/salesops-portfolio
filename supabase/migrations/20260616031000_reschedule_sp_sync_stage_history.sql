-- Reativa o cron diário de sp-sync-stage-history (desligado em 20260508120000).
-- Agora que (a) a função usa log_time e (b) o índice de dedupe é plano, a função
-- volta a gravar de fato. Captura, todo dia às 06:00 UTC, as mudanças de etapa /
-- won-lost dos deals modificados nas últimas 24h — mantém sp_stage_history fresco
-- sem depender de backfill manual.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
BEGIN
  PERFORM cron.unschedule('sp-sync-stage-history-daily');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'sp-sync-stage-history-daily',
  '0 6 * * *',
  $$
  SELECT net.http_post(
    url:='http://kong:8000/functions/v1/sp-sync-stage-history',
    headers:=jsonb_build_object('Content-Type', 'application/json', 'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key')),
    body:='{"hours_back": 24}'::jsonb
  ) AS request_id;
  $$
);
