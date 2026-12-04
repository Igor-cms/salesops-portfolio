-- Add floor columns and business days to monthly_planning table
ALTER TABLE monthly_planning 
ADD COLUMN IF NOT EXISTS floor_daily_revenue numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS floor_daily_orders integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS floor_weekly_revenue numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS floor_weekly_orders integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS business_days_in_month integer DEFAULT 22;

-- Add business_days column to weekly_targets for tracking
ALTER TABLE weekly_targets 
ADD COLUMN IF NOT EXISTS business_days integer DEFAULT 5;