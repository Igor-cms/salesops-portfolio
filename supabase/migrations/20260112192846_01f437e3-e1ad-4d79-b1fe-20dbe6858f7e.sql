-- Create table for manager feedback on PDI
CREATE TABLE public.pdi_manager_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pdi_id UUID REFERENCES public.user_pdi(id) ON DELETE CASCADE NOT NULL,
  author_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  feedback_content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.pdi_manager_feedback ENABLE ROW LEVEL SECURITY;

-- Policy: Only managers, owners, and developers can insert feedback
CREATE POLICY "Managers owners developers can insert feedback"
ON public.pdi_manager_feedback
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

-- Policy: Authors can update their own feedback
CREATE POLICY "Authors can update own feedback"
ON public.pdi_manager_feedback
FOR UPDATE
TO authenticated
USING (author_id = auth.uid())
WITH CHECK (author_id = auth.uid());

-- Policy: Authors can delete their own feedback
CREATE POLICY "Authors can delete own feedback"
ON public.pdi_manager_feedback
FOR DELETE
TO authenticated
USING (author_id = auth.uid());

-- Policy: All authenticated users can view feedback
CREATE POLICY "Authenticated can view feedback"
ON public.pdi_manager_feedback
FOR SELECT
TO authenticated
USING (true);

-- Create trigger for updating updated_at
CREATE TRIGGER update_pdi_manager_feedback_updated_at
BEFORE UPDATE ON public.pdi_manager_feedback
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();