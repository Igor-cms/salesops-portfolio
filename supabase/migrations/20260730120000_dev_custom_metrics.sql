-- Métricas customizadas do developer.
--
-- O dev não tem meta comercial, então o check-out dele era só a lista de tarefas.
-- Mas cada dev acumula responsabilidades próprias que merecem número ("leads do
-- bot gerados para os SDRs", "reuniões marcadas", "no-shows").
--
-- Por que tabela própria, e não daily_checkin_goals:
--   A meta do SDR é POR CONTA — ele tem uma meta na Summit e outra na Cedar.
--   A métrica do dev é DA PESSOA: "leads do bot" é a soma das quatro contas, não
--   um número por conta. Reaproveitar daily_checkin_goals obrigaria o dev a
--   cadastrar a mesma métrica 4× e preencher 4× por dia, e o valor diário não
--   teria onde morar (daily_checkin_logs também é por conta — gravar em todas
--   duplicaria o número em qualquer soma).
--
-- Duas tabelas, ambas no nível do usuário:
--   developer_metrics        → a definição (nome, origem, alvo)
--   developer_metric_entries → o valor de cada dia

-- Definição da métrica. Sem client_id de propósito: é da pessoa, atravessa contas.
CREATE TABLE IF NOT EXISTS public.developer_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- NULL = o dev informa o número no check-out. Preenchido = calculado a partir
  -- dos dados reais, somando TODAS as contas (ver src/lib/devMetricSources.ts).
  -- Ampliar esta lista exige mexer no resolvedor: uma fonte desconhecida viraria
  -- 0 silenciosamente, fazendo o dev assinar que não produziu nada.
  metric_source TEXT CHECK (metric_source IS NULL OR metric_source IN ('meetings_booked', 'meetings_no_show')),
  -- NULL = métrica de acompanhamento: mostra o número e não cobra explicação.
  -- Preenchido = ficar abaixo puxa a explicação obrigatória do check-out.
  daily_target NUMERIC,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- Valor de um dia. UNIQUE por (métrica, dia) para o check-out poder reenviar
-- sem duplicar — o dev pode refazer o check-out no mesmo dia.
CREATE TABLE IF NOT EXISTS public.developer_metric_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_id UUID NOT NULL REFERENCES public.developer_metrics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  value NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (metric_id, log_date)
);

CREATE INDEX IF NOT EXISTS developer_metric_entries_user_date_idx
  ON public.developer_metric_entries (user_id, log_date);

ALTER TABLE public.developer_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.developer_metric_entries ENABLE ROW LEVEL SECURITY;

-- Auto-serviço restrito a DEVELOPER: o dev cadastra e remove as próprias
-- métricas sem depender de gestor. Deliberadamente não vale para sales_rep — a
-- meta do SDR continua sendo definida pelo gestor.
DROP POLICY IF EXISTS "Developers manage own metrics" ON public.developer_metrics;
CREATE POLICY "Developers manage own metrics"
ON public.developer_metrics FOR ALL
USING (auth.uid() = user_id AND has_role(auth.uid(), 'developer'::app_role))
WITH CHECK (auth.uid() = user_id AND has_role(auth.uid(), 'developer'::app_role));

DROP POLICY IF EXISTS "Managers manage all dev metrics" ON public.developer_metrics;
CREATE POLICY "Managers manage all dev metrics"
ON public.developer_metrics FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role) OR is_owner(auth.uid()))
WITH CHECK (has_role(auth.uid(), 'manager'::app_role) OR is_owner(auth.uid()));

-- Leitura própria sem exigir a role: um dev que perde a role continua vendo o
-- histórico dele, e a tela não quebra.
DROP POLICY IF EXISTS "Users view own metrics" ON public.developer_metrics;
CREATE POLICY "Users view own metrics"
ON public.developer_metrics FOR SELECT
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Developers manage own metric entries" ON public.developer_metric_entries;
CREATE POLICY "Developers manage own metric entries"
ON public.developer_metric_entries FOR ALL
USING (auth.uid() = user_id AND has_role(auth.uid(), 'developer'::app_role))
WITH CHECK (auth.uid() = user_id AND has_role(auth.uid(), 'developer'::app_role));

DROP POLICY IF EXISTS "Managers manage all dev metric entries" ON public.developer_metric_entries;
CREATE POLICY "Managers manage all dev metric entries"
ON public.developer_metric_entries FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role) OR is_owner(auth.uid()))
WITH CHECK (has_role(auth.uid(), 'manager'::app_role) OR is_owner(auth.uid()));

DROP POLICY IF EXISTS "Users view own metric entries" ON public.developer_metric_entries;
CREATE POLICY "Users view own metric entries"
ON public.developer_metric_entries FOR SELECT
USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS update_developer_metrics_updated_at ON public.developer_metrics;
CREATE TRIGGER update_developer_metrics_updated_at
  BEFORE UPDATE ON public.developer_metrics
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS update_developer_metric_entries_updated_at ON public.developer_metric_entries;
CREATE TRIGGER update_developer_metric_entries_updated_at
  BEFORE UPDATE ON public.developer_metric_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
