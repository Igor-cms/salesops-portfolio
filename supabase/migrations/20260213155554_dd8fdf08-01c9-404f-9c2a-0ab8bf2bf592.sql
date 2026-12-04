
-- Create table for 1:1 meeting notes in PDI
CREATE TABLE public.pdi_one_on_one_meetings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  pdi_id UUID NOT NULL REFERENCES public.user_pdi(id) ON DELETE CASCADE,
  meeting_date DATE NOT NULL,
  notes TEXT,
  next_steps TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.pdi_one_on_one_meetings ENABLE ROW LEVEL SECURITY;

-- Policy: PDI owner can view their own meetings
CREATE POLICY "Users can view meetings on their own PDI"
ON public.pdi_one_on_one_meetings
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.user_pdi
    WHERE user_pdi.id = pdi_one_on_one_meetings.pdi_id
      AND user_pdi.user_id = auth.uid()
  )
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'owner')
  OR public.has_role(auth.uid(), 'developer')
);

-- Policy: Managers/owners/devs can insert
CREATE POLICY "Managers can create 1:1 meetings"
ON public.pdi_one_on_one_meetings
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'owner')
  OR public.has_role(auth.uid(), 'developer')
);

-- Policy: Author can update their own entries
CREATE POLICY "Authors can update their own meetings"
ON public.pdi_one_on_one_meetings
FOR UPDATE
USING (
  created_by = auth.uid()
  OR public.has_role(auth.uid(), 'owner')
  OR public.has_role(auth.uid(), 'developer')
);

-- Policy: Author can delete their own entries
CREATE POLICY "Authors can delete their own meetings"
ON public.pdi_one_on_one_meetings
FOR DELETE
USING (
  created_by = auth.uid()
  OR public.has_role(auth.uid(), 'owner')
  OR public.has_role(auth.uid(), 'developer')
);

-- Trigger for updated_at
CREATE TRIGGER update_pdi_one_on_one_meetings_updated_at
BEFORE UPDATE ON public.pdi_one_on_one_meetings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Index for faster lookups
CREATE INDEX idx_pdi_one_on_one_meetings_pdi_id ON public.pdi_one_on_one_meetings(pdi_id);
