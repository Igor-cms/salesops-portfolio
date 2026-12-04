-- Add excluded_owner_emails column to clients table
ALTER TABLE public.clients 
ADD COLUMN excluded_owner_emails TEXT[] DEFAULT '{}';

-- Add comment for documentation
COMMENT ON COLUMN public.clients.excluded_owner_emails IS 'List of owner emails whose deals should be excluded from pipeline view';
