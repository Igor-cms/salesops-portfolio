
-- Create personnel_costs table for tracking fixed and variable costs per employee
CREATE TABLE public.personnel_costs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  fixed_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
  benefits DECIMAL(12,2) NOT NULL DEFAULT 0,
  other_fixed_costs DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, effective_from)
);

-- Enable RLS
ALTER TABLE public.personnel_costs ENABLE ROW LEVEL SECURITY;

-- Create RLS policies - only owner, manager, developer can access
CREATE POLICY "Financial managers can view personnel costs"
ON public.personnel_costs
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can insert personnel costs"
ON public.personnel_costs
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can update personnel costs"
ON public.personnel_costs
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can delete personnel costs"
ON public.personnel_costs
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

-- Create trigger for updated_at
CREATE TRIGGER update_personnel_costs_updated_at
BEFORE UPDATE ON public.personnel_costs
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
