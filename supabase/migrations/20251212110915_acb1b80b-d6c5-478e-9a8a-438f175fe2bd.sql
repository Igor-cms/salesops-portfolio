-- Create table for user goal allocations linked to monthly planning
CREATE TABLE public.user_goal_allocations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  planning_id uuid NOT NULL REFERENCES public.monthly_planning(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  
  -- Allocation type: 'percentage' or 'fixed'
  allocation_type text NOT NULL DEFAULT 'fixed',
  
  -- Primary metrics allocation (from planning)
  revenue_allocation numeric DEFAULT 0,
  revenue_allocation_percent numeric DEFAULT 0,
  orders_allocation integer DEFAULT 0,
  orders_allocation_percent numeric DEFAULT 0,
  meetings_allocation integer DEFAULT 0,
  meetings_allocation_percent numeric DEFAULT 0,
  
  -- Notes for context
  notes text,
  
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  UNIQUE(planning_id, user_id)
);

-- Create table for supporting tasks/activities that contribute to goals
CREATE TABLE public.user_goal_tasks (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  allocation_id uuid NOT NULL REFERENCES public.user_goal_allocations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  
  -- Task definition
  task_name text NOT NULL,
  task_type text NOT NULL DEFAULT 'number', -- 'number', 'currency', 'percentage'
  target_value numeric DEFAULT 0,
  actual_value numeric DEFAULT 0,
  
  -- Optional: link to parent metric (revenue, orders, meetings)
  contributes_to text, -- 'revenue', 'orders', 'meetings', or null if standalone
  
  -- Progress tracking mode
  tracking_mode text NOT NULL DEFAULT 'manual', -- 'auto' or 'manual'
  
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.user_goal_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_goal_tasks ENABLE ROW LEVEL SECURITY;

-- Policies for user_goal_allocations
CREATE POLICY "Managers can manage allocations"
ON public.user_goal_allocations FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Owners can manage allocations"
ON public.user_goal_allocations FOR ALL
USING (is_owner(auth.uid()));

CREATE POLICY "Users can view own allocations"
ON public.user_goal_allocations FOR SELECT
USING (auth.uid() = user_id);

-- Policies for user_goal_tasks
CREATE POLICY "Managers can manage tasks"
ON public.user_goal_tasks FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Owners can manage tasks"
ON public.user_goal_tasks FOR ALL
USING (is_owner(auth.uid()));

CREATE POLICY "Users can manage own tasks"
ON public.user_goal_tasks FOR ALL
USING (auth.uid() = user_id);

-- Triggers for updated_at
CREATE TRIGGER update_user_goal_allocations_updated_at
BEFORE UPDATE ON public.user_goal_allocations
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_user_goal_tasks_updated_at
BEFORE UPDATE ON public.user_goal_tasks
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();