
-- Table for daily check-in/check-out settings per user
CREATE TABLE public.daily_checkin_settings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  checkin_time TIME NOT NULL DEFAULT '06:30:00',
  checkout_time TIME NOT NULL DEFAULT '12:45:00',
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  manager_direction TEXT,
  manager_question TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(user_id, client_id)
);

-- Table for daily check-in/check-out logs
CREATE TABLE public.daily_checkin_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  
  -- Check-in data
  checkin_at TIMESTAMP WITH TIME ZONE,
  checkin_can_achieve BOOLEAN,
  checkin_observation TEXT,
  daily_revenue_target NUMERIC DEFAULT 0,
  daily_orders_target INTEGER DEFAULT 0,
  daily_meetings_target INTEGER DEFAULT 0,
  priorities JSONB DEFAULT '[]'::jsonb,
  
  -- Check-out data
  checkout_at TIMESTAMP WITH TIME ZONE,
  checkout_revenue_achieved NUMERIC,
  checkout_orders_achieved INTEGER,
  checkout_meetings_achieved INTEGER,
  checkout_comments TEXT,
  checkout_difference_explanation TEXT,
  
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(user_id, client_id, log_date)
);

-- Enable RLS
ALTER TABLE public.daily_checkin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_checkin_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies for daily_checkin_settings
CREATE POLICY "Managers can manage all settings"
  ON public.daily_checkin_settings FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Owners can manage all settings"
  ON public.daily_checkin_settings FOR ALL
  USING (is_owner(auth.uid()));

CREATE POLICY "Users can view own settings"
  ON public.daily_checkin_settings FOR SELECT
  USING (auth.uid() = user_id);

-- RLS Policies for daily_checkin_logs
CREATE POLICY "Managers can view all logs"
  ON public.daily_checkin_logs FOR SELECT
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Owners can view all logs"
  ON public.daily_checkin_logs FOR SELECT
  USING (is_owner(auth.uid()));

CREATE POLICY "Users can manage own logs"
  ON public.daily_checkin_logs FOR ALL
  USING (auth.uid() = user_id);

-- Triggers for updated_at
CREATE TRIGGER update_daily_checkin_settings_updated_at
  BEFORE UPDATE ON public.daily_checkin_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_daily_checkin_logs_updated_at
  BEFORE UPDATE ON public.daily_checkin_logs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
