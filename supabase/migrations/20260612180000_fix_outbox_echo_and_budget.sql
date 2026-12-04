-- Incidente 2026-06-12: estouro do orçamento diário de tokens da API do
-- Pipedrive (Harbor e Cedar bloqueados até o reset).
--
-- Causa raiz: no primeiro full sync após a migration da réplica, as colunas
-- novas (owner_id, lost_reason, probability, label_ids...) saíram de NULL
-- para valor SEM o update_time mudar (o dado no Pipedrive não mudou). O
-- trigger da outbox interpretou como edição local e enfileirou ~35 mil
-- pushes de volta ao Pipedrive — valores idênticos (sem corrupção de dados),
-- mas cada PUT consome tokens e gera webhook de eco. Somado ao full sync
-- multi-entidade DE HORA EM HORA, o orçamento diário esgotou.
--
-- Correções:
--   1. Purga da fila de eco (pending/error -> skipped) antes do reset diário.
--   2. Trigger ganha guarda por `raw`: todo write de sync reescreve raw;
--      raw mudou = origem Pipedrive, nunca ecoar. Edição local não toca raw.
--   3. Full sync passa de horário para DIÁRIO (07:00 UTC); o incremental
--      (barato) volta a cobrir o topo da hora (*/15).
--   4. Tabela de checkpoints: o full sync vira resumável — quando o orçamento
--      do dia acaba, ele grava onde parou e continua na cota do dia seguinte.

-- 1) Purga da fila de eco -------------------------------------------------------
UPDATE public.pipedrive_outbox
SET status = 'skipped',
    error_message = 'descartado: eco do backfill de colunas novas (incidente 2026-06-12)',
    processed_at = now()
WHERE status IN ('pending', 'error');

-- 2) Trigger anti-eco reforçado --------------------------------------------------
CREATE OR REPLACE FUNCTION public.pipedrive_outbox_capture()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  entity TEXT := TG_ARGV[0];
  watched TEXT[] := string_to_array(TG_ARGV[1], ',');
  old_j JSONB := to_jsonb(OLD);
  new_j JSONB := to_jsonb(NEW);
  diff JSONB := '{}'::jsonb;
  col TEXT;
BEGIN
  -- Writes do sync sempre mudam update_time OU reescrevem raw (payload da
  -- API). Qualquer um dos dois mudando = origem Pipedrive; nao ecoar.
  IF new_j->'pipedrive_update_time' IS DISTINCT FROM old_j->'pipedrive_update_time'
     OR new_j->'update_time' IS DISTINCT FROM old_j->'update_time'
     OR new_j->'raw' IS DISTINCT FROM old_j->'raw' THEN
    RETURN NEW;
  END IF;
  FOREACH col IN ARRAY watched LOOP
    IF new_j->col IS DISTINCT FROM old_j->col THEN
      diff := diff || jsonb_build_object(col, new_j->col);
    END IF;
  END LOOP;
  IF diff = '{}'::jsonb THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.pipedrive_outbox (client_id, entity, pipedrive_id, operation, changed)
  VALUES (NEW.client_id, entity, NEW.pipedrive_id, 'update', diff);
  RETURN NEW;
END;
$$;

-- 3) Crons: full sync diário; incremental cobre o dia ----------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-sync-hourly') THEN
    PERFORM cron.unschedule('pipedrive-sync-hourly');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-sync-daily') THEN
    PERFORM cron.unschedule('pipedrive-sync-daily');
  END IF;
END $$;

SELECT cron.schedule(
  'pipedrive-sync-daily',
  '0 7 * * *',  -- 07:00 UTC = madrugada BRT, cota diária recém-renovada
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

DO $$
DECLARE jid bigint;
BEGIN
  SELECT jobid INTO jid FROM cron.job WHERE jobname = 'pipedrive-deals-incremental-hourly';
  IF jid IS NOT NULL THEN
    PERFORM cron.alter_job(jid, schedule := '*/15 10-22 * * *');
  END IF;
END $$;

-- 4) Checkpoints do full sync (retomada multi-dia) --------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_sync_checkpoints (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,             -- 'deals' | 'organizations' | 'persons' | ...
  next_start INTEGER NOT NULL DEFAULT 0,  -- offset de paginação a retomar
  completed_at TIMESTAMPTZ,         -- última varredura completa da entidade
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, entity)
);

ALTER TABLE public.pipedrive_sync_checkpoints ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can view sync checkpoints"
  ON public.pipedrive_sync_checkpoints FOR SELECT
  USING (has_role(auth.uid(), 'manager'::app_role));
