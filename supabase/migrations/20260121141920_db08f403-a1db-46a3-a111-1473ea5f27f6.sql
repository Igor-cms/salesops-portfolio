-- Add sales rep assignment columns to pipedrive_deals
ALTER TABLE public.pipedrive_deals 
ADD COLUMN IF NOT EXISTS assigned_sales_rep_id uuid REFERENCES public.profiles(id),
ADD COLUMN IF NOT EXISTS sale_assigned_at timestamptz,
ADD COLUMN IF NOT EXISTS sale_assigned_by uuid REFERENCES public.profiles(id);