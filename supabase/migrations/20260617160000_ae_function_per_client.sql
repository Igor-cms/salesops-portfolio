-- Função comercial (SDR/AE) com override por CONTA.
--
-- profiles.sales_function já define a função padrão da pessoa. Mas há casos em
-- que a função muda por conta — ex.: Jordan é gestor/sales_rep no geral, mas
-- atua como AE especificamente na Cedar. Para isso, daily_checkin_settings
-- (que já é por user+client) ganha um override opcional de função.
--
-- Resolução na tela: override da conta → função do perfil → inferência
-- (tem alocação de receita no mês = AE, senão SDR).

ALTER TABLE public.daily_checkin_settings
  ADD COLUMN IF NOT EXISTS sales_function TEXT
    CHECK (sales_function IN ('sdr', 'ae'));
