-- Scheduled function calls use a local-only Supabase API key stored in Vault.
-- The key itself is intentionally not seeded or committed.
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;
