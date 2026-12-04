
-- Create taxes table for tracking tax obligations
CREATE TABLE public.taxes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('percentage', 'fixed')),
  value DECIMAL(12,2) NOT NULL,
  applies_to TEXT NOT NULL CHECK (applies_to IN ('salary', 'revenue', 'commission', 'all', 'other')),
  reference_month DATE NOT NULL,
  due_date DATE NOT NULL,
  paid_at TIMESTAMP WITH TIME ZONE,
  payment_amount DECIMAL(12,2),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.taxes ENABLE ROW LEVEL SECURITY;

-- Create RLS policies - only owner, manager, developer can access
CREATE POLICY "Financial managers can view taxes"
ON public.taxes
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can insert taxes"
ON public.taxes
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can update taxes"
ON public.taxes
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

CREATE POLICY "Financial managers can delete taxes"
ON public.taxes
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

-- Create trigger for updated_at
CREATE TRIGGER update_taxes_updated_at
BEFORE UPDATE ON public.taxes
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
