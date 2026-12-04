-- Reduz consumo de tokens da API do Pipedrive em /v1/deals/:id/flow
-- e remarca o cron de sp-sync-stage-history para 06:30 BRT.
--
-- Fix no codigo (supabase/functions/sp-sync-stage-history/index.ts):
--   O filtro antigo usava pipedrive_deals.updated_at, coluna que e refrescada
--   a cada upsert do cron incremental (de hora em hora). Isso fazia a funcao
--   chamar /v1/deals/{id}/flow para ~200 deals/dia mesmo quando so ~10-20
--   tinham mudado de stage. O fix passa a filtrar por:
--     - pipedrive_stage_change_time (mantido pelo proprio Pipedrive, so muda
--       quando o deal pula de stage); OU
--     - status in (won,lost) com pipedrive_update_time recente (cobre deals
--       resolvidos sem mudanca explicita de stage_id).
--   Reducao estimada: ~90% de chamadas /flow, ~35% do consumo total.
--
-- Cron remarcado:
--   06:00 UTC (03:00 BRT) -> 09:30 UTC (06:30 BRT)
--   Garante que o snapshot diario do Pipeline Health esteja pronto antes
--   da equipe iniciar o trabalho as 07:00 BRT, mas terminando o sync antes
--   de qualquer uso manual (a funcao demora ~30-60s para todos os clientes).

DO $$
BEGIN
  PERFORM cron.unschedule('sp-sync-stage-history-daily');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'sp-sync-stage-history-daily',
  '30 9 * * *',
  $$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/sp-sync-stage-history',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
      )
    ),
    body := '{"hours_back": 24}'::jsonb
  ) AS request_id;
  $$
);
