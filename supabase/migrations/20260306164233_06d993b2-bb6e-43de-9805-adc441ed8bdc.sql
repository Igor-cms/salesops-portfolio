
CREATE TABLE public.deal_activity_custom_copies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  custom_subject TEXT,
  custom_copy TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(deal_id, activity_id)
);

ALTER TABLE public.deal_activity_custom_copies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage custom copies"
  ON public.deal_activity_custom_copies FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
