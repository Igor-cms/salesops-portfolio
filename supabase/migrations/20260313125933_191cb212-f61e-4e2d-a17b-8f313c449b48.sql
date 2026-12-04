
-- Add soft delete columns to daily_checkin_goals
ALTER TABLE public.daily_checkin_goals 
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES auth.users(id) DEFAULT NULL;

-- Create checkin_audit_log table
CREATE TABLE public.checkin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL,
  record_id uuid NOT NULL,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  performed_by uuid REFERENCES auth.users(id),
  performed_at timestamptz NOT NULL DEFAULT now(),
  client_id uuid REFERENCES public.clients(id),
  user_id uuid
);

-- Enable RLS
ALTER TABLE public.checkin_audit_log ENABLE ROW LEVEL SECURITY;

-- Managers/owners/developers can read audit logs
CREATE POLICY "Managers can read audit logs"
  ON public.checkin_audit_log
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'manager'));

-- Authenticated users can insert audit logs
CREATE POLICY "Authenticated users can insert audit logs"
  ON public.checkin_audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
