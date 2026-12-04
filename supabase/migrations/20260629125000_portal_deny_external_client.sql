-- Painel da Conta — HARDENING de isolamento do cliente externo.
--
-- Problema: o cliente externo (role 'client') recebe client_user_assignments e
-- por isso satisfaz has_client_access em DEZENAS de tabelas internas (ex.:
-- client_logins, commission_rules, monthly_planning), podendo lê-las via API
-- direta mesmo sem aparecer na UI do portal.
--
-- Correção: uma policy RESTRICTIVE (combinada via AND, sem mexer nas policies
-- permissivas existentes) negando o role 'client' nessas tabelas internas. As
-- tabelas que o portal precisa (clients, pipedrive_deals/pipelines/stages,
-- meetings, meeting_notes publicado, e as do próprio portal) NÃO entram.
-- Service role (edge functions/sync) ignora RLS, então a ingestão não é afetada.
--
-- Idempotente (drop+create) e resiliente (pula tabela inexistente via to_regclass).

CREATE OR REPLACE FUNCTION public.is_external_client(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'client'::app_role
  )
$fn$;

DO $do$
DECLARE
  t text;
  pol text;
  tables text[] := ARRAY[
    'canvas_cadence_flows'
    , 'canvas_email_templates'
    , 'canvas_objections'
    , 'canvas_stage_config'
    , 'client_bottlenecks'
    , 'client_documents'
    , 'client_logins'
    , 'client_methodology_steps'
    , 'commission_rules'
    , 'company_holidays'
    , 'funnel_channels'
    , 'funnel_stages'
    , 'impediments'
    , 'kpis'
    , 'manager_expectations'
    , 'monthly_planning'
    , 'one_on_one_requests'
    , 'pipedrive_activities'
    , 'pipedrive_deal_labels'
    , 'pipedrive_fields'
    , 'pipedrive_files'
    , 'pipedrive_leads'
    , 'pipedrive_notes'
    , 'pipedrive_outbox'
    , 'pipedrive_persons'
    , 'pipedrive_products'
    , 'pipedrive_sync_log'
    , 'pipedrive_users'
    , 'pipedrive_webhook_events'
    , 'sales_model_canvas'
    , 'sp_expected_rates'
    , 'sp_planning_targets'
    , 'sp_stage_history'
    , 'strategy_hypotheses'
    , 'task_statuses'
    , 'task_tags'
    , 'tasks'
    , 'weekly_targets'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      pol := 'deny_external_client_' || t;
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL USING (NOT public.is_external_client(auth.uid())) WITH CHECK (NOT public.is_external_client(auth.uid()))',
        pol, t
      );
    END IF;
  END LOOP;
END
$do$;
