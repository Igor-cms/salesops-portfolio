-- Create table for storing client platform logins
CREATE TABLE public.canvas_logins (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  canvas_id UUID NOT NULL REFERENCES public.sales_model_canvas(id) ON DELETE CASCADE,
  platform_name TEXT NOT NULL,
  login_url TEXT,
  username TEXT,
  password_hint TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create table for storing parallel processes
CREATE TABLE public.canvas_processes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  canvas_id UUID NOT NULL REFERENCES public.sales_model_canvas(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  steps TEXT,
  frequency TEXT,
  responsible TEXT,
  is_active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.canvas_logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_processes ENABLE ROW LEVEL SECURITY;

-- RLS policies for canvas_logins
CREATE POLICY "Users can view logins for their client canvases"
ON public.canvas_logins FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can insert logins for their client canvases"
ON public.canvas_logins FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can update logins for their client canvases"
ON public.canvas_logins FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can delete logins for their client canvases"
ON public.canvas_logins FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

-- RLS policies for canvas_processes
CREATE POLICY "Users can view processes for their client canvases"
ON public.canvas_processes FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can insert processes for their client canvases"
ON public.canvas_processes FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can update processes for their client canvases"
ON public.canvas_processes FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

CREATE POLICY "Users can delete processes for their client canvases"
ON public.canvas_processes FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.sales_model_canvas smc
    WHERE smc.id = canvas_id
    AND public.has_client_access(auth.uid(), smc.client_id)
  )
);

-- Add update triggers
CREATE TRIGGER update_canvas_logins_updated_at
BEFORE UPDATE ON public.canvas_logins
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_canvas_processes_updated_at
BEFORE UPDATE ON public.canvas_processes
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();