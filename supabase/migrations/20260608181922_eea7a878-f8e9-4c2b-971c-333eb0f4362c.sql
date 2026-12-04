
-- 1. Colunas no clients
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS pipedrive_webhook_token text UNIQUE,
  ADD COLUMN IF NOT EXISTS pipedrive_webhook_secret text,
  ADD COLUMN IF NOT EXISTS pipedrive_webhook_enabled_at timestamptz;

-- 2. Tabela de auditoria/idempotência
CREATE TABLE IF NOT EXISTS public.pipedrive_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  correlation_id text,
  event text NOT NULL,
  object text NOT NULL,
  deal_id text,
  pipedrive_event_time timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  status text NOT NULL DEFAULT 'received',
  error_message text,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS pipedrive_webhook_events_client_correlation_uniq
  ON public.pipedrive_webhook_events (client_id, correlation_id)
  WHERE correlation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS pipedrive_webhook_events_client_received_idx
  ON public.pipedrive_webhook_events (client_id, received_at DESC);

CREATE INDEX IF NOT EXISTS pipedrive_webhook_events_status_idx
  ON public.pipedrive_webhook_events (status) WHERE status IN ('error','received');

GRANT SELECT ON public.pipedrive_webhook_events TO authenticated;
GRANT ALL ON public.pipedrive_webhook_events TO service_role;

ALTER TABLE public.pipedrive_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "webhook events: read by client access"
  ON public.pipedrive_webhook_events
  FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));
