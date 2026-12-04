-- Submetas no check-in: uma meta personalizada pode ser "submeta" de outra
-- (parent_goal_id aponta para a meta-pai). A meta-pai vira um grupo cujo alvo e
-- realizado são a SOMA das submetas. Usado no check-in, check-out e reunião
-- diária para aninhar as submetas dentro do card da meta principal.
ALTER TABLE public.daily_checkin_goals
  ADD COLUMN IF NOT EXISTS parent_goal_id uuid
    REFERENCES public.daily_checkin_goals(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS daily_checkin_goals_parent_idx
  ON public.daily_checkin_goals(parent_goal_id);
