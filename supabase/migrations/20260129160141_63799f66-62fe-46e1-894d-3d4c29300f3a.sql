-- Fix #1: profiles_table_public_exposure
-- Add explicit authentication checks to profiles SELECT policies as defense-in-depth

-- Drop existing policies
DROP POLICY IF EXISTS "Approved users can view approved profiles" ON public.profiles;
DROP POLICY IF EXISTS "Developers can view all approved profiles" ON public.profiles;
DROP POLICY IF EXISTS "Managers can view approved profiles" ON public.profiles;
DROP POLICY IF EXISTS "Owners can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;

-- Recreate policies with explicit authentication checks
CREATE POLICY "Users can view own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);

CREATE POLICY "Approved users can view approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() IS NOT NULL 
  AND is_approved(auth.uid()) 
  AND is_approved = true
);

CREATE POLICY "Managers can view approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() IS NOT NULL 
  AND has_role(auth.uid(), 'manager'::app_role) 
  AND is_approved = true
);

CREATE POLICY "Developers can view all approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() IS NOT NULL 
  AND has_role(auth.uid(), 'developer'::app_role) 
  AND is_approved = true
);

CREATE POLICY "Owners can view all profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() IS NOT NULL 
  AND is_owner(auth.uid())
);

-- Fix #2: clients_api_keys_exposure
-- Create a secure view that excludes sensitive API keys for regular users
-- and update RLS to restrict access to sensitive columns

-- Create a view for public client data (excludes sensitive credentials)
CREATE OR REPLACE VIEW public.clients_safe
WITH (security_invoker=on) AS
SELECT 
  id,
  name,
  country,
  currency,
  logo_url,
  is_active,
  pipedrive_pipeline_id,
  pipedrive_won_stage_ids,
  excluded_owner_emails,
  google_calendar_email,
  created_at,
  updated_at
FROM public.clients;

-- IMPORTANT: We keep the existing RLS on clients table
-- The sensitive columns (pipedrive_api_key, google_calendar_access_token, google_calendar_refresh_token) 
-- should only be accessed by managers via edge functions, not directly by the client

-- Add comment to document the security model
COMMENT ON VIEW public.clients_safe IS 'Safe view of clients table that excludes sensitive API keys. Use this view for non-manager queries.';

-- Grant SELECT on the safe view to authenticated users
GRANT SELECT ON public.clients_safe TO authenticated;