-- Create table for Pipedrive pipeline stages
CREATE TABLE public.pipedrive_stages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  pipeline_id TEXT,
  name TEXT NOT NULL,
  stage_order INTEGER DEFAULT 0,
  active_flag BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

-- Enable RLS
ALTER TABLE public.pipedrive_stages ENABLE ROW LEVEL SECURITY;

-- Managers can manage stages
CREATE POLICY "Managers can manage stages"
ON public.pipedrive_stages
FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));

-- Users can view stages for assigned clients
CREATE POLICY "Users can view stages for assigned clients"
ON public.pipedrive_stages
FOR SELECT
USING (has_client_access(auth.uid(), client_id));

-- Add trigger for updated_at
CREATE TRIGGER update_pipedrive_stages_updated_at
BEFORE UPDATE ON public.pipedrive_stages
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();