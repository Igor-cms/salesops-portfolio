DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-deals-incremental-hourly') THEN
    PERFORM cron.unschedule('pipedrive-deals-incremental-hourly');
  END IF;
END $$;

SELECT cron.schedule(
  'pipedrive-deals-incremental-hourly',
  '*/15 10-22 * * *',
  $$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/pipedrive-deals-incremental',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
      )
    ),
    body := jsonb_build_object('clientId', c.id)
  )
  FROM public.clients c
  WHERE c.is_active = true AND c.pipedrive_api_key IS NOT NULL;
  $$
);
