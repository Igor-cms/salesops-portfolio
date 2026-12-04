-- Submetas com meta-mãe PADRÃO (Reuniões Marcadas / Leads Validados / Atividades).
-- As metas padrão não são linhas em daily_checkin_goals (vêm de
-- daily_checkin_settings + Pipedrive), então não dá para apontar parent_goal_id
-- (FK). Esta coluna marca a submeta como pertencente a uma métrica padrão.
-- Uma submeta usa parent_goal_id (pai personalizado) OU parent_std_metric
-- (pai padrão) — nunca os dois.
ALTER TABLE public.daily_checkin_goals
  ADD COLUMN IF NOT EXISTS parent_std_metric text
    CHECK (parent_std_metric IN ('meetings', 'orders', 'revenue'));
