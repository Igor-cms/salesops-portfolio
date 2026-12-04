-- Add commission_amount column to pipedrive_deals table
ALTER TABLE public.pipedrive_deals 
ADD COLUMN IF NOT EXISTS commission_amount NUMERIC DEFAULT NULL;