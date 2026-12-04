-- Create table to track deal progress in cadence flows
CREATE TABLE public.deal_cadence_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES public.pipedrive_deals(id) ON DELETE CASCADE,
  cadence_flow_id UUID NOT NULL REFERENCES public.canvas_cadence_flows(id) ON DELETE CASCADE,
  current_step_id UUID REFERENCES public.canvas_cadence_steps(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ DEFAULT now(),
  last_step_completed_at TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(deal_id, cadence_flow_id)
);

-- Enable RLS
ALTER TABLE public.deal_cadence_progress ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
CREATE POLICY "Managers can manage cadence progress"
ON public.deal_cadence_progress
FOR ALL
USING (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Sales reps can manage their deals cadence progress"
ON public.deal_cadence_progress
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.pipedrive_deals d
    JOIN public.client_user_assignments cua ON cua.client_id = d.client_id
    WHERE d.id = deal_cadence_progress.deal_id
    AND cua.user_id = auth.uid()
  )
);

-- Create trigger for updated_at
CREATE TRIGGER update_deal_cadence_progress_updated_at
BEFORE UPDATE ON public.deal_cadence_progress
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Add index for faster lookups
CREATE INDEX idx_deal_cadence_progress_deal_id ON public.deal_cadence_progress(deal_id);
CREATE INDEX idx_deal_cadence_progress_flow_id ON public.deal_cadence_progress(cadence_flow_id);