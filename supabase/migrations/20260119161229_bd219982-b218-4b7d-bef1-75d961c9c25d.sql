-- Add Pipedrive native timestamps to pipedrive_deals for accurate "entered stage today" tracking
ALTER TABLE public.pipedrive_deals 
ADD COLUMN IF NOT EXISTS pipedrive_add_time TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS pipedrive_update_time TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS pipedrive_stage_change_time TIMESTAMP WITH TIME ZONE;

-- Create index for efficient stage change date queries
CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_stage_change 
ON public.pipedrive_deals (client_id, stage_id, pipedrive_stage_change_time);

-- Create index for efficient add time queries (fallback)
CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_add_time 
ON public.pipedrive_deals (client_id, stage_id, pipedrive_add_time);

COMMENT ON COLUMN public.pipedrive_deals.pipedrive_add_time IS 'When the deal was created in Pipedrive (add_time from API)';
COMMENT ON COLUMN public.pipedrive_deals.pipedrive_update_time IS 'When the deal was last updated in Pipedrive (update_time from API)';
COMMENT ON COLUMN public.pipedrive_deals.pipedrive_stage_change_time IS 'When the deal last changed stages in Pipedrive (stage_change_time from API)';