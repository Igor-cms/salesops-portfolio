CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Reduce sp-sync-stage-history cron from hourly to daily.
--
-- The hourly schedule introduced in 20260420145935 is one of the main
-- consumers of the Pipedrive daily request budget: it calls
-- /v1/deals/{id}/flow once per deal modified in the last 24h, which for
-- our active clients translates to 200-500 Pipedrive requests every hour.
-- Combined with pipedrive-sync / pipedrive-fetch-won-deals / quick-sync,
-- this exhausts the per-token daily budget mid-morning, causing
-- pipedrive-fetch-won-deals to fail with HTTP 429 for the rest of the day
-- and producing the "Vendas de Hoje" cards that under-report deals.
--
-- New schedule: 06:00 UTC (03:00 BRT) — outside business hours, 24h-back
-- window still covers the previous day fully. Reassess after a week of
-- stable budget headroom; can be tightened to twice/day if needed.

DO $$
BEGIN
  PERFORM cron.unschedule('sp-sync-stage-history-hourly');
EXCEPTION WHEN OTHERS THEN
  NULL;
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
