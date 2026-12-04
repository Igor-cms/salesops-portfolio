-- Create pipedrive_organizations table
CREATE TABLE public.pipedrive_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  address_locality TEXT,
  address_country TEXT,
  address_postal_code TEXT,
  cc_email TEXT,
  owner_email TEXT,
  people_count INTEGER DEFAULT 0,
  open_deals_count INTEGER DEFAULT 0,
  won_deals_count INTEGER DEFAULT 0,
  lost_deals_count INTEGER DEFAULT 0,
  activities_count INTEGER DEFAULT 0,
  next_activity_date DATE,
  last_activity_date DATE,
  add_time TIMESTAMPTZ,
  update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(client_id, pipedrive_id)
);

-- Add org_pipedrive_id column to pipedrive_deals
ALTER TABLE public.pipedrive_deals 
ADD COLUMN org_pipedrive_id TEXT;

-- Enable RLS
ALTER TABLE public.pipedrive_organizations ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for pipedrive_organizations
CREATE POLICY "Users can view organizations for their assigned clients"
ON public.pipedrive_organizations
FOR SELECT
USING (
  client_id IN (
    SELECT client_id FROM public.client_user_assignments WHERE user_id = auth.uid()
  )
);

-- Create index for faster lookups
CREATE INDEX idx_pipedrive_organizations_client_pipedrive 
ON public.pipedrive_organizations(client_id, pipedrive_id);

CREATE INDEX idx_pipedrive_deals_org_pipedrive_id 
ON public.pipedrive_deals(org_pipedrive_id);