-- Desativa todos os crons que disparam chamadas automaticas a API do Pipedrive.
-- Decisao: o sync passa a ser 100% sob demanda (acionado por botao na UI).
-- Sem estes crons, pipedrive_deals e sp_stage_history nao sao mais atualizados
-- automaticamente e dependem de invocacao manual.
--
-- Lista todas as variantes historicas para garantir que nada fique vivo,
-- mesmo em ambientes onde algumas migrations passadas nao foram aplicadas.

DO $$
BEGIN
  PERFORM cron.unschedule('pipedrive-deals-incremental-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.unschedule('pipedrive-deals-incremental-30min');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.unschedule('pipedrive-sync-all-30min');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.unschedule('sp-sync-stage-history-daily');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.unschedule('sp-sync-stage-history-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
