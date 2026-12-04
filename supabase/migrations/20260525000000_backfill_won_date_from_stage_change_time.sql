-- Backfill won_date para deals "ganhos" via wonStageIds que nunca tiveram
-- won_time definido no Pipedrive (clientes que usam stage customizado de
-- "ganho" em vez do botão Won oficial).
--
-- Para esses deals: status = 'won' (overrideado pelo wonStageIds no sync)
-- mas won_time = null → won_date = null → card Quebra de Receita mostra €0.
--
-- Fix: usa pipedrive_stage_change_time (quando o deal chegou ao stage atual)
-- como data efetiva de fechamento.

UPDATE public.pipedrive_deals
SET won_date = pipedrive_stage_change_time::date
WHERE won_date IS NULL
  AND status = 'won'
  AND pipedrive_stage_change_time IS NOT NULL;
