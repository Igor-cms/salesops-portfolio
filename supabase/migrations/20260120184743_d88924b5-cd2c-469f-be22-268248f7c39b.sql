
-- Create financial_documents table for storing document references
CREATE TABLE public.financial_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('nota_fiscal', 'contrato_trabalho', 'invoice', 'recibo', 'outros')),
  name TEXT NOT NULL,
  description TEXT,
  file_path TEXT NOT NULL,
  file_type TEXT,
  file_size INTEGER,
  reference_month DATE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.financial_documents ENABLE ROW LEVEL SECURITY;

-- Create RLS policies - only owner, manager, developer can access
CREATE POLICY "Financial managers can view documents"
ON public.financial_documents
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can insert documents"
ON public.financial_documents
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Financial managers can update documents"
ON public.financial_documents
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

CREATE POLICY "Financial managers can delete documents"
ON public.financial_documents
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR 
  public.has_role(auth.uid(), 'manager') OR 
  public.has_role(auth.uid(), 'developer')
);

-- Create trigger for updated_at
CREATE TRIGGER update_financial_documents_updated_at
BEFORE UPDATE ON public.financial_documents
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create index for faster queries
CREATE INDEX idx_financial_documents_type ON public.financial_documents(type);
CREATE INDEX idx_financial_documents_user_id ON public.financial_documents(user_id);
CREATE INDEX idx_financial_documents_client_id ON public.financial_documents(client_id);

-- Create storage bucket for financial documents (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('financial-documents', 'financial-documents', false);

-- Storage policies for financial-documents bucket
CREATE POLICY "Financial managers can view financial documents"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'financial-documents' AND (
    public.has_role(auth.uid(), 'owner') OR 
    public.has_role(auth.uid(), 'manager') OR 
    public.has_role(auth.uid(), 'developer')
  )
);

CREATE POLICY "Financial managers can upload financial documents"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'financial-documents' AND (
    public.has_role(auth.uid(), 'owner') OR 
    public.has_role(auth.uid(), 'manager') OR 
    public.has_role(auth.uid(), 'developer')
  )
);

CREATE POLICY "Financial managers can update financial documents"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'financial-documents' AND (
    public.has_role(auth.uid(), 'owner') OR 
    public.has_role(auth.uid(), 'manager') OR 
    public.has_role(auth.uid(), 'developer')
  )
);

CREATE POLICY "Financial managers can delete financial documents"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'financial-documents' AND (
    public.has_role(auth.uid(), 'owner') OR 
    public.has_role(auth.uid(), 'manager') OR 
    public.has_role(auth.uid(), 'developer')
  )
);
