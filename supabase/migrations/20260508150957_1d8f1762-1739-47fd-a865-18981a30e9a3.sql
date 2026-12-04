ALTER TABLE public.pipedrive_deals ADD COLUMN IF NOT EXISTS won_time timestamptz;

CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_client_status_won_time
  ON public.pipedrive_deals (client_id, status, won_time);

UPDATE public.pipedrive_deals
   SET won_time = (won_date::timestamp AT TIME ZONE 'UTC') + interval '12 hours'
 WHERE status = 'won' AND won_date IS NOT NULL AND won_time IS NULL;