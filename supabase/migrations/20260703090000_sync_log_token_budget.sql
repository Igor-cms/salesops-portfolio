-- Observabilidade do orçamento diário de tokens da API do Pipedrive.
--
-- Contexto: desde 01/07 as contas Summit, Harbor e Northstar esgotam o budget
-- diário (x-daily-ratelimit-token-*) logo cedo, bloqueando o sync incremental,
-- a outbox e o enriquecimento de webhooks o dia inteiro. A maior parte do
-- consumo NÃO vem desta plataforma (nossos jobs custam ~2-8k tokens/dia por
-- conta; o esgotamento é de 35-42k antes das 9h UTC), então precisamos da
-- curva de saldo ao longo do dia para atribuir o consumo.
--
-- pipedrive-deals-incremental (a cada 15min) e pipedrive-sync (diário) passam
-- a gravar o último saldo visto nos headers de resposta do Pipedrive.

ALTER TABLE public.pipedrive_sync_log
  ADD COLUMN IF NOT EXISTS tokens_remaining integer,
  ADD COLUMN IF NOT EXISTS tokens_limit integer;

COMMENT ON COLUMN public.pipedrive_sync_log.tokens_remaining IS
  'x-daily-ratelimit-token-remaining da última resposta do Pipedrive neste run';
COMMENT ON COLUMN public.pipedrive_sync_log.tokens_limit IS
  'x-daily-ratelimit-token-limit da última resposta do Pipedrive neste run';
