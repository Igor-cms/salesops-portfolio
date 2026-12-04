-- Create document_requirements table to define required documents
CREATE TABLE public.document_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('client', 'employee')),
  document_type TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'once')),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.document_requirements ENABLE ROW LEVEL SECURITY;

-- Create policies - managers and owners can manage requirements
CREATE POLICY "Managers can view document requirements"
ON public.document_requirements
FOR SELECT
USING (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can insert document requirements"
ON public.document_requirements
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can update document requirements"
ON public.document_requirements
FOR UPDATE
USING (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete document requirements"
ON public.document_requirements
FOR DELETE
USING (
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'developer')
);

-- Insert default requirements
INSERT INTO public.document_requirements (entity_type, document_type, frequency) VALUES
  ('client', 'invoice', 'monthly'),
  ('client', 'nota_fiscal', 'monthly'),
  ('employee', 'comprovante_pagamento', 'monthly'),
  ('employee', 'nota_fiscal', 'monthly'),
  ('employee', 'contrato_trabalho', 'once');