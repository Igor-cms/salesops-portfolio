-- Add pipedrive_stage_id column to funnel_stages for linking to Pipedrive stages
ALTER TABLE public.funnel_stages ADD COLUMN pipedrive_stage_id TEXT;

-- Add index for faster lookups
CREATE INDEX idx_funnel_stages_pipedrive_stage_id ON public.funnel_stages(pipedrive_stage_id);