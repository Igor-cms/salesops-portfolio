
CREATE TABLE public.checkin_pause_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pause_date date NOT NULL UNIQUE,
  reason text,
  created_by uuid,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.checkin_pause_dates ENABLE ROW LEVEL SECURITY;

-- All authenticated users can view pause dates
CREATE POLICY "Authenticated users can view pause dates"
  ON public.checkin_pause_dates FOR SELECT
  TO authenticated USING (true);

-- Only managers/owners/developers can manage pause dates (has_role with manager covers owner+developer via umbrella)
CREATE POLICY "Managers can manage pause dates"
  ON public.checkin_pause_dates FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));
