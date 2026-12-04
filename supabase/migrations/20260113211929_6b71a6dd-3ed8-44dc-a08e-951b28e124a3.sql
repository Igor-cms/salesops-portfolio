-- Create client_logins table (logins linked directly to client)
CREATE TABLE public.client_logins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  platform_name TEXT NOT NULL,
  login_url TEXT,
  username TEXT,
  password_hint TEXT,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create client_documents table
CREATE TABLE public.client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  file_path TEXT NOT NULL,
  file_type TEXT,
  file_size INTEGER,
  category TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.client_logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_documents ENABLE ROW LEVEL SECURITY;

-- RLS policies for client_logins
CREATE POLICY "Managers and owners can manage all client logins"
ON public.client_logins
FOR ALL
USING (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'))
WITH CHECK (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'));

CREATE POLICY "Sales reps can view logins of assigned clients"
ON public.client_logins
FOR SELECT
USING (public.has_client_access(auth.uid(), client_id));

-- RLS policies for client_documents
CREATE POLICY "Managers and owners can manage all client documents"
ON public.client_documents
FOR ALL
USING (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'))
WITH CHECK (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'));

CREATE POLICY "Sales reps can view documents of assigned clients"
ON public.client_documents
FOR SELECT
USING (public.has_client_access(auth.uid(), client_id));

-- Create triggers for updated_at
CREATE TRIGGER update_client_logins_updated_at
  BEFORE UPDATE ON public.client_logins
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_client_documents_updated_at
  BEFORE UPDATE ON public.client_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Create storage bucket for client documents
INSERT INTO storage.buckets (id, name, public)
VALUES ('client-documents', 'client-documents', false);

-- Storage policies
CREATE POLICY "Authenticated users can upload client documents"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'client-documents');

CREATE POLICY "Users with client access can view documents"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'client-documents');

CREATE POLICY "Managers and owners can delete client documents"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'client-documents' 
  AND (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'))
);

-- Migrate existing canvas_logins to client_logins
INSERT INTO public.client_logins (client_id, platform_name, login_url, username, password_hint, notes, created_by, created_at, updated_at)
SELECT DISTINCT ON (smc.client_id, cl.platform_name) 
  smc.client_id, 
  cl.platform_name, 
  cl.login_url, 
  cl.username, 
  cl.password_hint, 
  cl.notes, 
  cl.created_by,
  cl.created_at,
  cl.updated_at
FROM public.canvas_logins cl
JOIN public.sales_model_canvas smc ON smc.id = cl.canvas_id;