-- Meta da métrica passa a ser definida NO CHECK-IN, dia a dia.
--
-- Antes o alvo vivia só em developer_metrics.daily_target (um valor fixo,
-- editado em Configurações). Na prática o dev quer chegar de manhã e dizer
-- "hoje a meta de Leads do Bot é 120" — o alvo é do DIA, como o do SDR.
--
-- Guardamos o alvo junto do valor, em developer_metric_entries: assim o
-- histórico preserva a meta que valia naquele dia, mesmo que ela mude depois.
-- developer_metrics.daily_target continua existindo como PADRÃO sugerido no
-- check-in do dia seguinte.

ALTER TABLE public.developer_metric_entries
  ADD COLUMN IF NOT EXISTS target NUMERIC;

COMMENT ON COLUMN public.developer_metric_entries.target IS
  'Meta definida no check-in daquele dia. NULL = só acompanhamento.';

-- O valor deixa de ser obrigatório no momento do check-in: de manhã existe meta
-- e ainda não existe realizado.
ALTER TABLE public.developer_metric_entries ALTER COLUMN value DROP NOT NULL;
