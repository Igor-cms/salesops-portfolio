-- Create role enum
CREATE TYPE public.app_role AS ENUM ('manager', 'sales_rep');

-- Create profiles table
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create user_roles table (separate from profiles for security)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, role)
);

-- Create clients table (multi-tenant)
CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  country TEXT,
  currency TEXT DEFAULT 'BRL',
  logo_url TEXT,
  pipedrive_api_key TEXT,
  pipedrive_pipeline_id TEXT,
  pipedrive_won_stage_ids TEXT[], -- Array of stage IDs considered "won"
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Client-user assignments (which users can access which clients)
CREATE TABLE public.client_user_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(client_id, user_id)
);

-- Monthly planning documents
CREATE TABLE public.monthly_planning (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  manager_id UUID REFERENCES auth.users(id),
  revenue_target DECIMAL(15,2),
  orders_target INTEGER,
  aov_target DECIMAL(15,2),
  pipeline_coverage_target DECIMAL(5,2), -- e.g., 3.0 for 3x
  daily_revenue_target DECIMAL(15,2),
  executive_summary TEXT,
  what_worked TEXT,
  what_didnt_work TEXT,
  playbook_changes TEXT,
  lessons_learned TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(client_id, year, month)
);

-- KPIs per planning period
CREATE TABLE public.kpis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID REFERENCES public.monthly_planning(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  formula TEXT,
  unit TEXT,
  target_value DECIMAL(15,2),
  current_value DECIMAL(15,2),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Weekly targets within a planning period
CREATE TABLE public.weekly_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID REFERENCES public.monthly_planning(id) ON DELETE CASCADE NOT NULL,
  week_number INTEGER NOT NULL CHECK (week_number >= 1 AND week_number <= 5),
  revenue_target DECIMAL(15,2),
  orders_target INTEGER,
  aov_target DECIMAL(15,2),
  revenue_actual DECIMAL(15,2) DEFAULT 0,
  orders_actual INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(planning_id, week_number)
);

-- Funnel/channel breakdown
CREATE TABLE public.funnel_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID REFERENCES public.monthly_planning(id) ON DELETE CASCADE NOT NULL,
  channel_name TEXT NOT NULL,
  target_revenue DECIMAL(15,2),
  target_sales INTEGER,
  target_aov DECIMAL(15,2),
  mix_percentage DECIMAL(5,2),
  actual_revenue DECIMAL(15,2) DEFAULT 0,
  actual_sales INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Reverse calculator stages
CREATE TABLE public.funnel_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID REFERENCES public.monthly_planning(id) ON DELETE CASCADE NOT NULL,
  stage_name TEXT NOT NULL,
  stage_order INTEGER NOT NULL,
  target_conversion_rate DECIMAL(5,2),
  current_conversion_rate DECIMAL(5,2),
  required_volume INTEGER,
  actual_volume INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Internal tasks (non-CRM)
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  due_date DATE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  pipedrive_deal_id TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Commission rules per client
CREATE TABLE public.commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE, -- NULL means applies to all reps
  rule_type TEXT NOT NULL CHECK (rule_type IN ('percentage', 'per_product', 'bonus')),
  percentage DECIMAL(5,2),
  product_type TEXT,
  bonus_threshold DECIMAL(15,2),
  bonus_amount DECIMAL(15,2),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Manager expectations/messages to reps
CREATE TABLE public.manager_expectations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  from_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  to_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  message TEXT NOT NULL,
  period_start DATE,
  period_end DATE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Synced Pipedrive deals
CREATE TABLE public.pipedrive_deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  pipedrive_id TEXT NOT NULL,
  title TEXT,
  amount DECIMAL(15,2),
  currency TEXT,
  status TEXT,
  pipeline_id TEXT,
  stage_id TEXT,
  owner_email TEXT,
  organization_name TEXT,
  expected_close_date DATE,
  won_date DATE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(client_id, pipedrive_id)
);

-- Synced Pipedrive activities
CREATE TABLE public.pipedrive_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  pipedrive_id TEXT NOT NULL,
  type TEXT,
  subject TEXT,
  due_date DATE,
  done BOOLEAN DEFAULT false,
  owner_email TEXT,
  deal_pipedrive_id TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(client_id, pipedrive_id)
);

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_user_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_planning ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manager_expectations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipedrive_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipedrive_activities ENABLE ROW LEVEL SECURITY;

-- Security definer function to check roles
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- Function to check if user has access to a client
CREATE OR REPLACE FUNCTION public.has_client_access(_user_id UUID, _client_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.client_user_assignments
    WHERE user_id = _user_id AND client_id = _client_id
  ) OR public.has_role(_user_id, 'manager')
$$;

-- RLS Policies for profiles
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Managers can view all profiles" ON public.profiles FOR SELECT USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for user_roles
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Managers can manage roles" ON public.user_roles FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for clients
CREATE POLICY "Users can view assigned clients" ON public.clients FOR SELECT USING (public.has_client_access(auth.uid(), id));
CREATE POLICY "Managers can manage clients" ON public.clients FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for client_user_assignments
CREATE POLICY "Users can view own assignments" ON public.client_user_assignments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Managers can manage assignments" ON public.client_user_assignments FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for monthly_planning (access based on client)
CREATE POLICY "Users can view planning for assigned clients" ON public.monthly_planning FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Managers can manage planning" ON public.monthly_planning FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for kpis
CREATE POLICY "Users can view KPIs" ON public.kpis FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.monthly_planning mp WHERE mp.id = planning_id AND public.has_client_access(auth.uid(), mp.client_id))
);
CREATE POLICY "Managers can manage KPIs" ON public.kpis FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for weekly_targets
CREATE POLICY "Users can view weekly targets" ON public.weekly_targets FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.monthly_planning mp WHERE mp.id = planning_id AND public.has_client_access(auth.uid(), mp.client_id))
);
CREATE POLICY "Managers can manage weekly targets" ON public.weekly_targets FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for funnel_channels
CREATE POLICY "Users can view funnel channels" ON public.funnel_channels FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.monthly_planning mp WHERE mp.id = planning_id AND public.has_client_access(auth.uid(), mp.client_id))
);
CREATE POLICY "Managers can manage funnel channels" ON public.funnel_channels FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for funnel_stages
CREATE POLICY "Users can view funnel stages" ON public.funnel_stages FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.monthly_planning mp WHERE mp.id = planning_id AND public.has_client_access(auth.uid(), mp.client_id))
);
CREATE POLICY "Managers can manage funnel stages" ON public.funnel_stages FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for tasks
CREATE POLICY "Users can view own tasks" ON public.tasks FOR SELECT USING (auth.uid() = assigned_to);
CREATE POLICY "Users can manage own tasks" ON public.tasks FOR ALL USING (auth.uid() = assigned_to);
CREATE POLICY "Managers can view all tasks" ON public.tasks FOR SELECT USING (public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Managers can manage all tasks" ON public.tasks FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for commission_rules
CREATE POLICY "Users can view commission rules for assigned clients" ON public.commission_rules FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Managers can manage commission rules" ON public.commission_rules FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for manager_expectations
CREATE POLICY "Users can view expectations sent to them" ON public.manager_expectations FOR SELECT USING (auth.uid() = to_user_id);
CREATE POLICY "Managers can manage expectations" ON public.manager_expectations FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for pipedrive_deals
CREATE POLICY "Users can view deals for assigned clients" ON public.pipedrive_deals FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Managers can manage deals" ON public.pipedrive_deals FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- RLS Policies for pipedrive_activities
CREATE POLICY "Users can view activities for assigned clients" ON public.pipedrive_activities FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Managers can manage activities" ON public.pipedrive_activities FOR ALL USING (public.has_role(auth.uid(), 'manager'));

-- Trigger to create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name');
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Add update triggers
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_clients_updated_at BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_monthly_planning_updated_at BEFORE UPDATE ON public.monthly_planning FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_kpis_updated_at BEFORE UPDATE ON public.kpis FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_weekly_targets_updated_at BEFORE UPDATE ON public.weekly_targets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_funnel_channels_updated_at BEFORE UPDATE ON public.funnel_channels FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_funnel_stages_updated_at BEFORE UPDATE ON public.funnel_stages FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_commission_rules_updated_at BEFORE UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_pipedrive_deals_updated_at BEFORE UPDATE ON public.pipedrive_deals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_pipedrive_activities_updated_at BEFORE UPDATE ON public.pipedrive_activities FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();