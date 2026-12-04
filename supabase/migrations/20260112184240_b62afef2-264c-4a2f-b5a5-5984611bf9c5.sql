-- Create the update_updated_at_column function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create user_pdi table (Individual Development Plan)
CREATE TABLE public.user_pdi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  year integer NOT NULL,
  career_goals text,
  strengths text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  UNIQUE(user_id, year)
);

-- Create pdi_development_points table
CREATE TABLE public.pdi_development_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pdi_id uuid REFERENCES public.user_pdi(id) ON DELETE CASCADE NOT NULL,
  title text NOT NULL,
  description text,
  category text,
  priority integer DEFAULT 1,
  status text DEFAULT 'pending',
  target_date date,
  completion_date date,
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Create pdi_action_items table
CREATE TABLE public.pdi_action_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  development_point_id uuid REFERENCES public.pdi_development_points(id) ON DELETE CASCADE NOT NULL,
  action_description text NOT NULL,
  due_date date,
  is_completed boolean DEFAULT false,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);

-- Create pdi_ai_insights table
CREATE TABLE public.pdi_ai_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pdi_id uuid REFERENCES public.user_pdi(id) ON DELETE CASCADE NOT NULL,
  insight_type text NOT NULL,
  content text NOT NULL,
  data_period_start date,
  data_period_end date,
  generated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.user_pdi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdi_development_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdi_action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdi_ai_insights ENABLE ROW LEVEL SECURITY;

-- RLS Policies for user_pdi
CREATE POLICY "Users can view own PDI or managers can view all"
ON public.user_pdi FOR SELECT TO authenticated
USING (
  user_id = auth.uid() OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Users can insert own PDI"
ON public.user_pdi FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid() OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Users can update own PDI or managers can update all"
ON public.user_pdi FOR UPDATE TO authenticated
USING (
  user_id = auth.uid() OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  user_id = auth.uid() OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete PDI"
ON public.user_pdi FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- RLS Policies for pdi_development_points
CREATE POLICY "Users can view development points of accessible PDIs"
ON public.pdi_development_points FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_pdi p
    WHERE p.id = pdi_development_points.pdi_id
    AND (
      p.user_id = auth.uid() OR
      public.has_role(auth.uid(), 'owner') OR
      public.has_role(auth.uid(), 'manager') OR
      public.has_role(auth.uid(), 'developer')
    )
  )
);

CREATE POLICY "Users can manage development points of accessible PDIs"
ON public.pdi_development_points FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_pdi p
    WHERE p.id = pdi_development_points.pdi_id
    AND (
      p.user_id = auth.uid() OR
      public.has_role(auth.uid(), 'owner') OR
      public.has_role(auth.uid(), 'manager') OR
      public.has_role(auth.uid(), 'developer')
    )
  )
);

-- RLS Policies for pdi_action_items
CREATE POLICY "Users can view action items of accessible development points"
ON public.pdi_action_items FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.pdi_development_points dp
    JOIN public.user_pdi p ON p.id = dp.pdi_id
    WHERE dp.id = pdi_action_items.development_point_id
    AND (
      p.user_id = auth.uid() OR
      public.has_role(auth.uid(), 'owner') OR
      public.has_role(auth.uid(), 'manager') OR
      public.has_role(auth.uid(), 'developer')
    )
  )
);

CREATE POLICY "Users can manage action items of accessible development points"
ON public.pdi_action_items FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.pdi_development_points dp
    JOIN public.user_pdi p ON p.id = dp.pdi_id
    WHERE dp.id = pdi_action_items.development_point_id
    AND (
      p.user_id = auth.uid() OR
      public.has_role(auth.uid(), 'owner') OR
      public.has_role(auth.uid(), 'manager') OR
      public.has_role(auth.uid(), 'developer')
    )
  )
);

-- RLS Policies for pdi_ai_insights
CREATE POLICY "Users can view AI insights of accessible PDIs"
ON public.pdi_ai_insights FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_pdi p
    WHERE p.id = pdi_ai_insights.pdi_id
    AND (
      p.user_id = auth.uid() OR
      public.has_role(auth.uid(), 'owner') OR
      public.has_role(auth.uid(), 'manager') OR
      public.has_role(auth.uid(), 'developer')
    )
  )
);

CREATE POLICY "System can manage AI insights"
ON public.pdi_ai_insights FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- Create updated_at triggers
CREATE TRIGGER update_user_pdi_updated_at
  BEFORE UPDATE ON public.user_pdi
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_pdi_development_points_updated_at
  BEFORE UPDATE ON public.pdi_development_points
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();