-- Quebra de prospects (new new / reprospect cold / reprospect hot) com metas
-- mensais próprias, e meta mensal de reuniões marcadas editável no nível do
-- planejamento da conta (sobrepõe a soma de user_goals quando preenchida).
ALTER TABLE public.monthly_planning
  ADD COLUMN IF NOT EXISTS meetings_target int,
  ADD COLUMN IF NOT EXISTS expected_prospects_new int,
  ADD COLUMN IF NOT EXISTS expected_prospects_reprospect_cold int,
  ADD COLUMN IF NOT EXISTS expected_prospects_reprospect_hot int;
