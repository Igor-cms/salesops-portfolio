-- Add new columns for rule configuration
ALTER TABLE public.commission_rules 
  ADD COLUMN scope text DEFAULT 'global' CHECK (scope IN ('global', 'specific_user')),
  ADD COLUMN activity_type text CHECK (activity_type IN ('lead', 'meeting', 'deal')),
  ADD COLUMN fixed_amount numeric(10,2);

-- Make client_id nullable for global rules
ALTER TABLE public.commission_rules 
  ALTER COLUMN client_id DROP NOT NULL;