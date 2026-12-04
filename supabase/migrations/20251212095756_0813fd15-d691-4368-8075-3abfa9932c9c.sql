-- Add override columns for manual goal adjustments
ALTER TABLE public.daily_checkin_settings
ADD COLUMN override_daily_revenue NUMERIC DEFAULT NULL,
ADD COLUMN override_daily_orders INTEGER DEFAULT NULL,
ADD COLUMN override_daily_meetings INTEGER DEFAULT NULL,
ADD COLUMN use_auto_calculated_revenue BOOLEAN DEFAULT true,
ADD COLUMN use_auto_calculated_orders BOOLEAN DEFAULT true,
ADD COLUMN use_auto_calculated_meetings BOOLEAN DEFAULT true;