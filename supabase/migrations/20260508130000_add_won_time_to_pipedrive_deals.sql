-- Adiciona won_time (timestamp com timezone) em pipedrive_deals.
--
-- Hoje a tabela so guarda won_date (DATE em UTC) — a hora exata do
-- fechamento e descartada na sincronizacao. Isso causa um bug no
-- "Vendas de Hoje" do Dashboard: como uma data UTC sozinha nao
-- representa um dia BRT precisamente, o filtro acaba retornando uma
-- janela de 48h e deals fechados ontem entre 21:00-23:59 BRT vazam
-- para "hoje".
--
-- Esta migration apenas adiciona a coluna nova. As Edge Functions
-- que sincronizam deals serao atualizadas em paralelo para popular
-- won_time a partir do payload do Pipedrive (que ja contem essa info).
-- won_date continua existindo e sendo populada para nao quebrar os
-- ~25 outros callers no codigo que ainda dependem dela.

ALTER TABLE public.pipedrive_deals
  ADD COLUMN IF NOT EXISTS won_time TIMESTAMPTZ;

-- Index parcial para acelerar queries de "vendas em uma janela de tempo"
-- (used by Dashboard "Vendas de Hoje" e futuras migracoes de outros callers).
CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_won_time
  ON public.pipedrive_deals (client_id, won_time)
  WHERE status = 'won';
