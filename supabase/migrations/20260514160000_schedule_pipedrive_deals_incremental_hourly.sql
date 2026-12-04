-- Reagenda pipedrive-deals-incremental para rodar de hora em hora das 07h às 19h BRT.
-- BRT = UTC-3 → 07h-19h BRT = 10h-22h UTC → schedule: '0 10-22 * * *'
-- Replica exatamente o que o botão "Atualizar" do Dashboard faz: chama
-- pipedrive-deals-incremental para cada cliente ativo com pipedrive_api_key.

DO $$
BEGIN
  PERFORM cron.unschedule('pipedrive-deals-incremental-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'pipedrive-deals-incremental-hourly',
  '0 10-22 * * *',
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
