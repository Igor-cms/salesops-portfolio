-- Drop existing policies for client_logins
DROP POLICY IF EXISTS "Managers and owners can manage all client logins" ON public.client_logins;
DROP POLICY IF EXISTS "Users can view client logins for assigned clients" ON public.client_logins;

-- Create updated policies for client_logins including developer role
CREATE POLICY "Managers owners and developers can manage all client logins"
ON public.client_logins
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

CREATE POLICY "Users can view client logins for assigned clients"
ON public.client_logins
FOR SELECT
TO authenticated
USING (
  public.has_client_access(auth.uid(), client_id)
);

-- Drop existing policies for client_documents
DROP POLICY IF EXISTS "Managers and owners can manage all documents" ON public.client_documents;
DROP POLICY IF EXISTS "Users can view documents for assigned clients" ON public.client_documents;

-- Create updated policies for client_documents including developer role
CREATE POLICY "Managers owners and developers can manage all documents"
ON public.client_documents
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

CREATE POLICY "Users can view documents for assigned clients"
ON public.client_documents
FOR SELECT
TO authenticated
USING (
  public.has_client_access(auth.uid(), client_id)
);