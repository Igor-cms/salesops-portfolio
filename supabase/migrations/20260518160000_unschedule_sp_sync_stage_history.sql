DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sp-sync-stage-history-daily') THEN
    PERFORM cron.unschedule('sp-sync-stage-history-daily');
  END IF;
END $$;
