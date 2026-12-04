-- O ajuste manual passa a ser por COMPONENTE da comissão, não no total.
--
-- O total é soma: editá-lo direto criava uma linha em que os valores de leads,
-- reuniões e vendas ao lado não explicavam o número. Ajustando a parcela, a
-- soma continua sendo soma e a conta fecha na tela.
--
-- Colunas nulas significam "usar o que as regras calcularam" — por isso três
-- colunas anuláveis, e não um valor único. Não há valor_calculado guardado: o
-- cálculo é refeito a cada abertura da tela, então o comparativo sai de graça.
--
-- Troca direta de colunas: a tabela nasceu na migration anterior, do mesmo dia,
-- e ainda não tinha nenhuma linha.

ALTER TABLE public.commission_overrides
  DROP COLUMN IF EXISTS valor,
  DROP COLUMN IF EXISTS valor_calculado;

ALTER TABLE public.commission_overrides
  ADD COLUMN IF NOT EXISTS valor_leads numeric,
  ADD COLUMN IF NOT EXISTS valor_meetings numeric,
  ADD COLUMN IF NOT EXISTS valor_deals numeric;

COMMENT ON COLUMN public.commission_overrides.valor_leads IS
  'Comissão de leads ajustada à mão. Nulo = usar o cálculo por regras.';
COMMENT ON COLUMN public.commission_overrides.valor_meetings IS
  'Comissão de reuniões ajustada à mão. Nulo = usar o cálculo por regras.';
COMMENT ON COLUMN public.commission_overrides.valor_deals IS
  'Comissão de vendas ajustada à mão. Nulo = usar o cálculo por regras.';
