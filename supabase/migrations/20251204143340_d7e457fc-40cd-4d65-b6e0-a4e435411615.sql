-- Add unique constraint for pipedrive_deals upsert
ALTER TABLE public.pipedrive_deals 
ADD CONSTRAINT pipedrive_deals_client_pipedrive_unique 
UNIQUE (client_id, pipedrive_id);

-- Add unique constraint for pipedrive_activities upsert
ALTER TABLE public.pipedrive_activities 
ADD CONSTRAINT pipedrive_activities_client_pipedrive_unique 
UNIQUE (client_id, pipedrive_id);