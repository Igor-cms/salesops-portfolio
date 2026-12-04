ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS last_deals_sync timestamptz;

CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_update_time
  ON public.pipedrive_deals (client_id, pipedrive_update_time DESC);

CREATE TABLE IF NOT EXISTS public.pipedrive_sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  function_name text NOT NULL,
  mode text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text,
  records_upserted int NOT NULL DEFAULT 0,
  records_deleted int NOT NULL DEFAULT 0,
  pipedrive_calls int NOT NULL DEFAULT 0,
  error_message text
);

CREATE INDEX IF NOT EXISTS idx_sync_log_client_started
  ON public.pipedrive_sync_log (client_id, started_at DESC);

ALTER TABLE public.pipedrive_sync_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view sync log for assigned clients" ON public.pipedrive_sync_log;
DROP POLICY IF EXISTS "Managers can manage sync log" ON public.pipedrive_sync_log;

CREATE POLICY "Users can view sync log for assigned clients"
  ON public.pipedrive_sync_log FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage sync log"
  ON public.pipedrive_sync_log FOR ALL
  USING (public.has_role(auth.uid(), 'manager'));