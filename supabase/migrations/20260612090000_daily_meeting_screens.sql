-- Tela da reuniao diaria (check-in/check-out do time comercial).
--
-- O grosso dos dados ja existe: metas diarias em daily_checkin_goals (com
-- vinculo a tipos de atividade do Pipedrive), alocacao mensal de receita em
-- user_goal_allocations, metas por funil em pipeline_monthly_targets (1 AE por
-- conta -> a meta do funil do cliente E a meta do AE) e realizados na replica
-- do Pipedrive (pipedrive_activities, pipedrive_deals) e em meetings.
--
-- Esta migration adiciona o que falta:
--   1. profiles.sales_function: classifica SDR vs AE (com inferencia no
--      frontend quando nulo: tem alocacao de receita no mes -> AE).
--   2. company_holidays: feriados configuraveis por cliente (dias uteis reais).
--   3. impediments: impedimento nao se discute na reuniao; registra, ganha
--      dono e prazo, e envelhece ate ser resolvido.
--   4. one_on_one_requests: o "Marcar conversa 1:1" — pendencia do gestor no
--      mesmo dia, com dedupe diario por pessoa (vermelho registra sozinho).

-- 1) Funcao comercial no perfil -----------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS sales_function TEXT
    CHECK (sales_function IN ('sdr', 'ae'));

-- 2) Feriados por cliente -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_holidays (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, holiday_date)
);

ALTER TABLE public.company_holidays ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage holidays"
  ON public.company_holidays FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view holidays for assigned clients"
  ON public.company_holidays FOR SELECT
  USING (has_client_access(auth.uid(), client_id));

-- 3) Impedimentos -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.impediments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,            -- pessoa travada pelo impedimento
  description TEXT NOT NULL,
  owner_name TEXT NOT NULL,         -- dono da resolucao (pode nao ser usuario do app)
  owner_user_id UUID,               -- quando o dono e um usuario do app
  due_date DATE,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_impediments_open
  ON public.impediments (client_id, user_id)
  WHERE resolved_at IS NULL;

ALTER TABLE public.impediments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage impediments"
  ON public.impediments FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view impediments for assigned clients"
  ON public.impediments FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE POLICY "Users can add impediments for assigned clients"
  ON public.impediments FOR INSERT
  WITH CHECK (has_client_access(auth.uid(), client_id));
CREATE POLICY "Users can update impediments for assigned clients"
  ON public.impediments FOR UPDATE
  USING (has_client_access(auth.uid(), client_id));

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.impediments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4) Conversas 1:1 ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.one_on_one_requests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,            -- pessoa que precisa da conversa
  request_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT NOT NULL,             -- motivo do status em uma frase
  status_color TEXT NOT NULL CHECK (status_color IN ('yellow', 'red')),
  auto_created BOOLEAN NOT NULL DEFAULT false,  -- vermelho registra sozinho
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- Uma pendencia por pessoa por dia: o botao e o registro automatico viram
-- no-op (upsert) se ja houver conversa marcada hoje.
CREATE UNIQUE INDEX IF NOT EXISTS one_on_one_requests_person_day_uniq
  ON public.one_on_one_requests (client_id, user_id, request_date);

CREATE INDEX IF NOT EXISTS idx_one_on_one_requests_open
  ON public.one_on_one_requests (client_id, request_date DESC)
  WHERE status = 'open';

ALTER TABLE public.one_on_one_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage 1:1 requests"
  ON public.one_on_one_requests FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view 1:1 requests for assigned clients"
  ON public.one_on_one_requests FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE POLICY "Users can add 1:1 requests for assigned clients"
  ON public.one_on_one_requests FOR INSERT
  WITH CHECK (has_client_access(auth.uid(), client_id));
