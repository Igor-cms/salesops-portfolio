-- Check-out Semanal (revisão de sexta-feira).
--
-- Substitui a planilha: esperado acumulado por dias úteis reais (nunca ÷4,43),
-- projeção de fechamento por ritmo recente, semáforo automático, causas como
-- registros estruturados e compromissos com dono/idade revisados toda semana.
--
-- O fechamento da semana NÃO é um snapshot: tudo é derivado das datas dos
-- realizados que já vivem no sistema (pipedrive_deals.won_date, atividades,
-- meetings). Esta migration adiciona apenas o que não existe:
--   1. weekly_commitments: compromissos da reunião (dono, prazo, vínculo).
--   2. recovery_plan_items: plano de recuperação por conta/SDR e semana.
--   3. note_categories + structured_notes: causas categorizadas dos desvios.
--   4. goal_change_log + trigger: mudanças de meta com autor (motivo
--      preenchível depois), anotadas no histórico semanal do SDR.
--   5. Rastro reunião -> negócio: pipedrive_deals.origin_meeting_id (FK para
--      meetings) + no_origin_reason para a exceção explícita (inbound /
--      indicação). Receita herda o rastro por join: deal -> meeting ->
--      booked_by_user_id (SDR), com tempo de ciclo = won_time - scheduled_at.
--      Histórico sem vínculo aparece como "origem não rastreada".
--   6. Limiar do semáforo semanal configurável em app_settings.

-- 1) Compromissos ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.weekly_commitments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  description TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_user_id UUID,
  due_date DATE,
  week_end_date DATE NOT NULL,      -- sexta da semana em que foi criado
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  sdr_user_id UUID,                 -- vínculo opcional com SDR
  pipeline_id TEXT,                 -- vínculo opcional com funil
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped')),
  done_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_weekly_commitments_open
  ON public.weekly_commitments (week_end_date DESC) WHERE status = 'open';

ALTER TABLE public.weekly_commitments ENABLE ROW LEVEL SECURITY;
-- Reunião executiva é do time inteiro: leitura para autenticados; gestão por
-- managers; qualquer participante registra e conclui compromissos.
CREATE POLICY "Authenticated can view commitments"
  ON public.weekly_commitments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can add commitments"
  ON public.weekly_commitments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update commitments"
  ON public.weekly_commitments FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Managers can delete commitments"
  ON public.weekly_commitments FOR DELETE
  USING (has_role(auth.uid(), 'manager'::app_role));

-- 2) Plano de recuperação ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recovery_plan_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  week_end_date DATE NOT NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  sdr_user_id UUID,                 -- plano de SDR em atenção (sem conta)
  description TEXT NOT NULL,        -- negócio ou ação concreta
  estimated_value NUMERIC DEFAULT 0,
  pipeline_id TEXT,                 -- funil de onde o valor virá
  help_needed TEXT,                 -- o que o responsável precisa de ajuda
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recovery_plan_week
  ON public.recovery_plan_items (week_end_date, client_id);

ALTER TABLE public.recovery_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can view recovery plans"
  ON public.recovery_plan_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can add recovery plans"
  ON public.recovery_plan_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update recovery plans"
  ON public.recovery_plan_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Managers can delete recovery plans"
  ON public.recovery_plan_items FOR DELETE
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.recovery_plan_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3) Notas estruturadas (causas) ----------------------------------------------
CREATE TABLE IF NOT EXISTS public.note_categories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO public.note_categories (name, sort_order) VALUES
  ('Dependência de aprovação', 1),
  ('Lista atrasada', 2),
  ('Reactivation', 3),
  ('Férias/ausência', 4),
  ('Outro', 99)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.note_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can view note categories"
  ON public.note_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Managers can manage note categories"
  ON public.note_categories FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE TABLE IF NOT EXISTS public.structured_notes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,            -- pessoa a que o desvio se refere (SDR/AE)
  week_end_date DATE NOT NULL,
  category_id UUID REFERENCES public.note_categories(id),
  description TEXT NOT NULL,
  is_impediment BOOLEAN NOT NULL DEFAULT false,
  owner_name TEXT,                  -- dono, quando impedimento
  due_date DATE,                    -- prazo, quando impedimento
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_structured_notes_person_week
  ON public.structured_notes (user_id, week_end_date DESC);

ALTER TABLE public.structured_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can view structured notes"
  ON public.structured_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can add structured notes"
  ON public.structured_notes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Managers can manage structured notes"
  ON public.structured_notes FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));

-- 4) Log de mudanças de meta ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.goal_change_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  goal_id UUID NOT NULL,
  client_id UUID,
  user_id UUID,                     -- dono da meta
  field TEXT NOT NULL,              -- 'daily_target' | 'monthly_target'
  old_value NUMERIC,
  new_value NUMERIC,
  reason TEXT,                      -- preenchível depois da mudança
  changed_by UUID,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_goal_change_log_goal
  ON public.goal_change_log (goal_id, changed_at DESC);

ALTER TABLE public.goal_change_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can view goal changes"
  ON public.goal_change_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can annotate goal changes"
  ON public.goal_change_log FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Managers can manage goal changes"
  ON public.goal_change_log FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));

-- Trigger: toda alteração de meta em daily_checkin_goals vira registro com
-- autor. O motivo é anotado depois (a UI pede; a linha existe de toda forma).
CREATE OR REPLACE FUNCTION public.log_goal_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.daily_target IS DISTINCT FROM OLD.daily_target THEN
    INSERT INTO public.goal_change_log (goal_id, client_id, user_id, field, old_value, new_value, changed_by)
    VALUES (NEW.id, NEW.client_id, NEW.user_id, 'daily_target', OLD.daily_target, NEW.daily_target, auth.uid());
  END IF;
  IF NEW.monthly_target IS DISTINCT FROM OLD.monthly_target THEN
    INSERT INTO public.goal_change_log (goal_id, client_id, user_id, field, old_value, new_value, changed_by)
    VALUES (NEW.id, NEW.client_id, NEW.user_id, 'monthly_target', OLD.monthly_target, NEW.monthly_target, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS log_goal_change ON public.daily_checkin_goals;
CREATE TRIGGER log_goal_change
  AFTER UPDATE ON public.daily_checkin_goals
  FOR EACH ROW EXECUTE FUNCTION public.log_goal_change();

-- 5) Rastro reunião -> negócio ---------------------------------------------------
ALTER TABLE public.pipedrive_deals
  ADD COLUMN IF NOT EXISTS origin_meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS no_origin_reason TEXT;  -- exceção explícita (inbound/indicação)

CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_origin_meeting
  ON public.pipedrive_deals (origin_meeting_id) WHERE origin_meeting_id IS NOT NULL;

-- 6) Limiar do semáforo semanal configurável -------------------------------------
INSERT INTO public.app_settings (key, value)
VALUES (
  'weekly_semaphore',
  '{"green": 0.95, "yellow": 0.80, "pace_factor": 2, "pace_window_days": 10, "pace_recent_days": 5, "pace_recent_weight": 2}'::jsonb
)
ON CONFLICT (key) DO NOTHING;
