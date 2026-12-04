-- Métrica do developer vira ESCOLHA DE CATÁLOGO, não texto livre.
--
-- Antes o dev digitava o nome da métrica e escolhia a origem. Na prática ele não
-- quer batizar nada: quer escolher "Leads do Bot" e ver o total somado das
-- quatro contas. O nome passa a vir do catálogo em src/lib/devMetricSources.ts,
-- então:
--   - `name` deixa de ser obrigatório (fica só como rótulo histórico);
--   - a unicidade passa a ser por (user_id, metric_source) — não faz sentido a
--     mesma pessoa ter "Reuniões marcadas" duas vezes;
--   - o CHECK ganha as duas fontes novas.
--
-- Fontes novas e de onde saem (todas somando as 4 contas):
--   leads_validated → daily_checkin_logs.checkout_orders_achieved do time.
--                     "Leads Validados" é o que os SDRs declaram no check-out.
--   bot_leads       → dentro de checkout_custom_goals_achieved, a submeta de
--                     orders cujo nome fala de BOT. Os SDRs cadastraram esse
--                     recorte com nomes diferentes ("Leads BOT", "Leads
--                     validados BOT"), então o resolvedor casa por padrão de
--                     texto, igual ao que o check-out já faz com "Reuniões
--                     Feitas". Nome exato não dá para exigir: são 5 metas
--                     ativas escritas de 2 jeitos por 5 pessoas.

ALTER TABLE public.developer_metrics ALTER COLUMN name DROP NOT NULL;

ALTER TABLE public.developer_metrics
  DROP CONSTRAINT IF EXISTS developer_metrics_user_id_name_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'developer_metrics_user_source_key'
  ) THEN
    ALTER TABLE public.developer_metrics
      ADD CONSTRAINT developer_metrics_user_source_key UNIQUE (user_id, metric_source);
  END IF;
END $$;

ALTER TABLE public.developer_metrics
  DROP CONSTRAINT IF EXISTS developer_metrics_metric_source_check;

ALTER TABLE public.developer_metrics
  ADD CONSTRAINT developer_metrics_metric_source_check
  CHECK (metric_source IN ('meetings_booked', 'meetings_no_show', 'leads_validated', 'bot_leads'));

-- A métrica manual sem fonte deixa de existir: linhas antigas (o teste inicial)
-- não têm como ser exibidas no catálogo e são desativadas.
UPDATE public.developer_metrics SET is_active = false WHERE metric_source IS NULL;
