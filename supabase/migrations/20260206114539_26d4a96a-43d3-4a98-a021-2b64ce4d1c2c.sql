-- Add columns to clients table for pipeline categorization
ALTER TABLE clients
ADD COLUMN IF NOT EXISTS cs_pipeline_ids text[] DEFAULT '{}',
ADD COLUMN IF NOT EXISTS new_wallet_pipeline_ids text[] DEFAULT '{}';