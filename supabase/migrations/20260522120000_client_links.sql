-- Create client_links table (important links linked directly to client)
CREATE TABLE public.client_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.client_links ENABLE ROW LEVEL SECURITY;

-- RLS policies (mirror client_logins)
CREATE POLICY "Managers owners and developers can manage all client links"
ON public.client_links
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Users can view client links for assigned clients"
ON public.client_links
FOR SELECT
TO authenticated
USING (
  public.has_client_access(auth.uid(), client_id)
);

-- Trigger for updated_at
CREATE TRIGGER update_client_links_updated_at
  BEFORE UPDATE ON public.client_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
