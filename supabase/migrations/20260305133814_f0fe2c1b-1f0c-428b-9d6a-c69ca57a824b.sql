
CREATE TABLE public.canvas_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  canvas_id UUID REFERENCES public.sales_model_canvas(id) ON DELETE SET NULL,
  stage_config_id UUID REFERENCES public.canvas_stage_config(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'outreach',
  title TEXT NOT NULL,
  subject_line TEXT,
  body_template TEXT NOT NULL,
  use_count INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.canvas_email_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users with client access can view email templates"
  ON public.canvas_email_templates FOR SELECT TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Users with client access can insert email templates"
  ON public.canvas_email_templates FOR INSERT TO authenticated
  WITH CHECK (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Users with client access can update email templates"
  ON public.canvas_email_templates FOR UPDATE TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Users with client access can delete email templates"
  ON public.canvas_email_templates FOR DELETE TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE TRIGGER update_canvas_email_templates_updated_at
  BEFORE UPDATE ON public.canvas_email_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
