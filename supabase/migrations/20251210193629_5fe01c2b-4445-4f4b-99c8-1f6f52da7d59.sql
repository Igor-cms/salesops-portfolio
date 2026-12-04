-- Create rep_company_assignments table to track which companies each sales rep represents
CREATE TABLE public.rep_company_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_rep_id UUID NOT NULL,
  company_name TEXT NOT NULL,
  company_email TEXT,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  first_meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'automatic',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  
  -- One rep can only represent one client per company
  UNIQUE(sales_rep_id, company_name)
);

-- Enable RLS
ALTER TABLE public.rep_company_assignments ENABLE ROW LEVEL SECURITY;

-- Managers can manage all assignments
CREATE POLICY "Managers can manage all assignments"
ON public.rep_company_assignments
FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

-- Users can view their own assignments
CREATE POLICY "Users can view own assignments"
ON public.rep_company_assignments
FOR SELECT
USING (auth.uid() = sales_rep_id);

-- Users can insert their own assignments
CREATE POLICY "Users can insert own assignments"
ON public.rep_company_assignments
FOR INSERT
WITH CHECK (auth.uid() = sales_rep_id);

-- Create trigger for updated_at
CREATE TRIGGER update_rep_company_assignments_updated_at
BEFORE UPDATE ON public.rep_company_assignments
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();