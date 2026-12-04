-- Add pipeline_id to funnel_stages to support multiple funnels per planning
ALTER TABLE public.funnel_stages 
ADD COLUMN pipeline_id text;

-- Add pipeline_name for display purposes
ALTER TABLE public.funnel_stages 
ADD COLUMN pipeline_name text;

-- Create index for efficient querying
CREATE INDEX idx_funnel_stages_pipeline ON public.funnel_stages(planning_id, pipeline_id);