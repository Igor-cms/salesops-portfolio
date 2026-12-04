-- Create table for custom daily checkin goals
CREATE TABLE public.daily_checkin_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  goal_name TEXT NOT NULL,
  goal_type TEXT NOT NULL DEFAULT 'number', -- 'currency', 'number', 'percentage'
  monthly_target NUMERIC DEFAULT 0,
  is_auto_calculated BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  
  UNIQUE(user_id, client_id, goal_name)
);

-- Add columns to daily_checkin_logs for custom goals
ALTER TABLE public.daily_checkin_logs 
ADD COLUMN IF NOT EXISTS custom_goals_targets JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS checkout_custom_goals_achieved JSONB DEFAULT '[]'::jsonb;

-- Enable RLS
ALTER TABLE public.daily_checkin_goals ENABLE ROW LEVEL SECURITY;

-- RLS policies for daily_checkin_goals
CREATE POLICY "Managers can manage all goals"
ON public.daily_checkin_goals FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Owners can manage all goals"
ON public.daily_checkin_goals FOR ALL
USING (is_owner(auth.uid()));

CREATE POLICY "Users can view own goals"
ON public.daily_checkin_goals FOR SELECT
USING (auth.uid() = user_id);

-- Trigger for updated_at
CREATE TRIGGER update_daily_checkin_goals_updated_at
BEFORE UPDATE ON public.daily_checkin_goals
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();