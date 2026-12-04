-- Create app_settings table for global key-value configuration
CREATE TABLE IF NOT EXISTS public.app_settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Anyone authenticated can read settings
CREATE POLICY "Authenticated users can read app_settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (true);

-- Only owners, managers and developers can write settings
CREATE POLICY "Privileged users can write app_settings"
  ON public.app_settings FOR ALL
  TO authenticated
  USING (
    is_owner(auth.uid())
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  )
  WITH CHECK (
    is_owner(auth.uid())
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  );

-- Seed default value for goals_clients_hidden
INSERT INTO public.app_settings (key, value)
VALUES ('goals_clients_hidden', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;
