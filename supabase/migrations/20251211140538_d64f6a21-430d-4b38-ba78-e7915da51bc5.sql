-- Create user goals table
CREATE TABLE public.user_goals (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  
  -- Monthly targets
  monthly_revenue_target NUMERIC DEFAULT 0,
  monthly_orders_target INTEGER DEFAULT 0,
  monthly_meetings_target INTEGER DEFAULT 0,
  
  -- Weekly targets (can be auto-calculated or manually set)
  weekly_revenue_target NUMERIC DEFAULT 0,
  weekly_orders_target INTEGER DEFAULT 0,
  weekly_meetings_target INTEGER DEFAULT 0,
  
  -- Daily targets
  daily_revenue_target NUMERIC DEFAULT 0,
  daily_orders_target INTEGER DEFAULT 0,
  daily_meetings_target INTEGER DEFAULT 0,
  
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  
  UNIQUE(user_id, client_id, year, month)
);

-- Enable RLS
ALTER TABLE public.user_goals ENABLE ROW LEVEL SECURITY;

-- Owners and managers can manage all goals
CREATE POLICY "Owners can manage all goals"
ON public.user_goals
FOR ALL
USING (is_owner(auth.uid()));

CREATE POLICY "Managers can manage goals for their clients"
ON public.user_goals
FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

-- Users can view their own goals
CREATE POLICY "Users can view own goals"
ON public.user_goals
FOR SELECT
USING (auth.uid() = user_id);

-- Add trigger for updated_at
CREATE TRIGGER update_user_goals_updated_at
BEFORE UPDATE ON public.user_goals
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();