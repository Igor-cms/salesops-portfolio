-- Add contact information columns to pipedrive_deals table
ALTER TABLE pipedrive_deals ADD COLUMN IF NOT EXISTS person_name TEXT;
ALTER TABLE pipedrive_deals ADD COLUMN IF NOT EXISTS person_email TEXT;
ALTER TABLE pipedrive_deals ADD COLUMN IF NOT EXISTS person_phone TEXT;
ALTER TABLE pipedrive_deals ADD COLUMN IF NOT EXISTS org_address TEXT;