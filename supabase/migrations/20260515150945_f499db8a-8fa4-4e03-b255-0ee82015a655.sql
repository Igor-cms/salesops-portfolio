
-- Helper: fix function search_path
CREATE OR REPLACE FUNCTION public.is_approved_user(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND is_approved = true); $$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public
AS $$ begin new.updated_at := now(); return new; end $$;

-- TIER A: Manager/Owner only
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'personnel_costs','financial_documents','financial_transactions','taxes',
    'client_logins','canvas_logins','canvas_processes','checkin_audit_log'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Managers can manage %1$I" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Managers can manage %1$I" ON public.%1$I FOR ALL TO authenticated USING (public.has_role(auth.uid(), ''manager''::app_role)) WITH CHECK (public.has_role(auth.uid(), ''manager''::app_role))', t);
  END LOOP;
END $$;

-- TIER B: Approved authenticated users
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'annual_strategy','annual_objectives','annual_client_projections','annual_monthly_targets',
    'canvas_cadence_conditions','canvas_cadence_flows','canvas_cadence_step_copies','canvas_cadence_steps',
    'canvas_email_templates','canvas_stage_config','sales_model_canvas','client_methodology_steps',
    'document_requirements','deal_activity_custom_copies','deal_cadence_progress',
    'pipedrive_organizations','meeting_status_logs','client_documents','client_bottlenecks',
    'strategy_hypotheses','developer_checkin_tasks','task_subtasks','task_comments',
    'task_statuses','task_tags','checkin_pause_dates','user_goal_allocations','user_goal_tasks'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Approved users full access %1$I" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Approved users full access %1$I" ON public.%1$I FOR ALL TO authenticated USING (public.is_approved_user(auth.uid())) WITH CHECK (public.is_approved_user(auth.uid()))', t);
  END LOOP;
END $$;

-- task_tag_assignments already has policies, just enable RLS
ALTER TABLE public.task_tag_assignments ENABLE ROW LEVEL SECURITY;

-- TIER C: Per-user privacy

-- notifications
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
CREATE POLICY "Users view own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role));
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Managers manage notifications" ON public.notifications;
CREATE POLICY "Managers manage notifications" ON public.notifications
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'manager'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role));
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
CREATE POLICY "System can insert notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);

-- daily_checkin_*
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['daily_checkin_logs','daily_checkin_settings','daily_checkin_goals'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Owner or manager %1$I" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Owner or manager %1$I" ON public.%1$I FOR ALL TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), ''manager''::app_role)) WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), ''manager''::app_role))', t);
  END LOOP;
END $$;

-- user_pdi
ALTER TABLE public.user_pdi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner or manager user_pdi" ON public.user_pdi;
CREATE POLICY "Owner or manager user_pdi" ON public.user_pdi
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role));

-- pdi children with pdi_id column
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pdi_development_points','pdi_one_on_one_meetings','pdi_ai_insights','pdi_manager_feedback'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "PDI owner or manager %1$I" ON public.%1$I', t);
    EXECUTE format($f$
      CREATE POLICY "PDI owner or manager %1$I" ON public.%1$I
      FOR ALL TO authenticated
      USING (
        public.has_role(auth.uid(), 'manager'::app_role)
        OR EXISTS (SELECT 1 FROM public.user_pdi p WHERE p.id = %1$I.pdi_id AND p.user_id = auth.uid())
      )
      WITH CHECK (
        public.has_role(auth.uid(), 'manager'::app_role)
        OR EXISTS (SELECT 1 FROM public.user_pdi p WHERE p.id = %1$I.pdi_id AND p.user_id = auth.uid())
      )
    $f$, t);
  END LOOP;
END $$;

-- pdi_action_items: chain through pdi_development_points
ALTER TABLE public.pdi_action_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "PDI owner or manager pdi_action_items" ON public.pdi_action_items;
CREATE POLICY "PDI owner or manager pdi_action_items" ON public.pdi_action_items
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'manager'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.pdi_development_points dp
      JOIN public.user_pdi p ON p.id = dp.pdi_id
      WHERE dp.id = pdi_action_items.development_point_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'manager'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.pdi_development_points dp
      JOIN public.user_pdi p ON p.id = dp.pdi_id
      WHERE dp.id = pdi_action_items.development_point_id AND p.user_id = auth.uid()
    )
  );

-- suggestion_responses
ALTER TABLE public.suggestion_responses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Author or manager suggestion_responses" ON public.suggestion_responses;
CREATE POLICY "Author or manager suggestion_responses" ON public.suggestion_responses
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role));

-- Tighten commission_rules SELECT to managers only
DROP POLICY IF EXISTS "Users can view commission rules" ON public.commission_rules;
CREATE POLICY "Managers can view commission rules" ON public.commission_rules
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'manager'::app_role));
