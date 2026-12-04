-- Add target_user_ids column for multi-select support
ALTER TABLE commission_rules 
ADD COLUMN target_user_ids text[] DEFAULT NULL;

-- Migrate existing data from user_id to target_user_ids
UPDATE commission_rules 
SET target_user_ids = ARRAY[user_id] 
WHERE user_id IS NOT NULL AND target_user_ids IS NULL;