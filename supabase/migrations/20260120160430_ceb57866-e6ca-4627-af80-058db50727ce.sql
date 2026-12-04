-- Add columns to track if meeting resulted in a sale
ALTER TABLE public.meetings 
ADD COLUMN IF NOT EXISTS resulted_in_sale BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS closing_sales_rep_id UUID REFERENCES public.profiles(id),
ADD COLUMN IF NOT EXISTS sale_commission_amount DECIMAL(10, 2),
ADD COLUMN IF NOT EXISTS sale_recorded_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS sale_recorded_by UUID REFERENCES public.profiles(id);