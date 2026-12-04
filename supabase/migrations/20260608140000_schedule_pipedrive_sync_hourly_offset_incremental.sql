-- Schedule the full "Sync Pipedrive" reconciliation hourly (10-22 UTC) and offset
-- the lightweight "Atualizar" incremental cron off the top of the hour so the two
-- never run at the same time.
--
-- Rationale: the full sync (pipedrive-sync) already updates everything the
-- incremental (pipedrive-deals-incremental) would, so at the top of each hour the
-- full sync REPLACES the incremental. The incremental keeps running only at
-- :15/:30/:45 to keep the dashboard fresh between full syncs. This avoids duplicate
-- Pipedrive calls and wasted requests/tokens at :00.

-- 1) Move the incremental ("Atualizar") off minute 0 (was '*/15 10-22 * * *').
--    It now fires only at :15, :30 and :45, leaving :00 to the full sync.
DO $$
DECLARE jid bigint;
BEGIN
  SELECT jobid INTO jid FROM cron.job WHERE jobname = 'pipedrive-deals-incremental-hourly';
  IF jid IS NOT NULL THEN
    PERFORM cron.alter_job(jid, schedule := '15,30,45 10-22 * * *');
  END IF;
END $$;

-- 2) Schedule the full "Sync Pipedrive" at the top of each hour, 10-22 UTC.
--    An empty JSON body triggers DISPATCHER mode, which fans out one background
--    worker per active account with a Pipedrive API key (all accounts).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-sync-hourly') THEN
    PERFORM cron.unschedule('pipedrive-sync-hourly');
  END IF;
END $$;

SELECT cron.schedule(
  'pipedrive-sync-hourly',
  '0 10-22 * * *',
  $job$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/pipedrive-sync',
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
