-- Add new strategy fields to monthly_planning
ALTER TABLE monthly_planning
ADD COLUMN IF NOT EXISTS main_objective text,
ADD COLUMN IF NOT EXISTS strategy_description text,
ADD COLUMN IF NOT EXISTS strategist_notes text;