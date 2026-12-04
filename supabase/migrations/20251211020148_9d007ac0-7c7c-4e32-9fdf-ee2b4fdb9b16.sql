-- Drop the restrictive unique constraint that prevents same rep from having same company for different clients
ALTER TABLE public.rep_company_assignments 
DROP CONSTRAINT IF EXISTS rep_company_assignments_sales_rep_id_company_name_key;

-- Create new unique constraint that allows same rep + same company for different clients
-- but prevents exact duplicates (same rep + same company + same client)
ALTER TABLE public.rep_company_assignments 
ADD CONSTRAINT rep_company_assignments_rep_company_client_unique 
UNIQUE (sales_rep_id, company_name, client_id);