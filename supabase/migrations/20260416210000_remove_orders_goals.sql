-- Remove orders goal columns from all tables
-- This migration removes the "meta de pedidos" (orders goals) feature entirely.
-- Revenue, meetings, and custom goals remain unaffected.

ALTER TABLE monthly_planning DROP COLUMN IF EXISTS orders_target;
ALTER TABLE monthly_planning DROP COLUMN IF EXISTS floor_daily_orders;
ALTER TABLE monthly_planning DROP COLUMN IF EXISTS floor_weekly_orders;

ALTER TABLE weekly_targets DROP COLUMN IF EXISTS orders_target;

ALTER TABLE user_goals DROP COLUMN IF EXISTS monthly_orders_target;
ALTER TABLE user_goals DROP COLUMN IF EXISTS weekly_orders_target;
ALTER TABLE user_goals DROP COLUMN IF EXISTS daily_orders_target;

ALTER TABLE user_goal_allocations DROP COLUMN IF EXISTS orders_allocation;
ALTER TABLE user_goal_allocations DROP COLUMN IF EXISTS orders_allocation_percent;

ALTER TABLE daily_checkin_logs DROP COLUMN IF EXISTS daily_orders_target;
ALTER TABLE daily_checkin_logs DROP COLUMN IF EXISTS checkout_orders_achieved;

ALTER TABLE daily_checkin_settings DROP COLUMN IF EXISTS override_daily_orders;
ALTER TABLE daily_checkin_settings DROP COLUMN IF EXISTS use_auto_calculated_orders;
