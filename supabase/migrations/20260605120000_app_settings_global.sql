-- Global key/value application settings shared across ALL users and devices.
-- First use case: the "Mostrar/Ocultar" toggle on the "Minhas Metas" (Goals)
-- page. Hiding the client-details section (below "Visão por Período") must be a
-- GLOBAL action — when an authorized user hides it, every user sees it hidden;
-- showing it again reveals it for everyone. The state must survive refreshes and
-- be identical for any user/device, so it lives here instead of localStorage.

CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Anyone authenticated can READ settings (so all users observe the global state).
DROP POLICY IF EXISTS "app_settings readable by authenticated" ON public.app_settings;
CREATE POLICY "app_settings readable by authenticated"
  ON public.app_settings
  FOR SELECT
  TO authenticated
  USING (true);

-- Only authorized roles (owner, manager, developer) can WRITE settings.
DROP POLICY IF EXISTS "app_settings writable by authorized roles" ON public.app_settings;
CREATE POLICY "app_settings writable by authorized roles"
  ON public.app_settings
  FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
    OR public.has_role(auth.uid(), 'developer'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
    OR public.has_role(auth.uid(), 'developer'::app_role)
  );

-- Seed the Goals client-details visibility flag (visible by default).
INSERT INTO public.app_settings (key, value)
VALUES ('goals_client_details_hidden', '{"hidden": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Realtime so the toggle propagates live to every open Goals page.
ALTER TABLE public.app_settings REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
