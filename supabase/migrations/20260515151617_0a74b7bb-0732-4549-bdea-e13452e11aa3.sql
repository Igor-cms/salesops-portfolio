
-- 1) Lock down diagnostic_sessions: keep anon INSERT only, remove anon SELECT/UPDATE
DROP POLICY IF EXISTS "anon read" ON public.diagnostic_sessions;
DROP POLICY IF EXISTS "anon update" ON public.diagnostic_sessions;
DROP POLICY IF EXISTS "authenticated update" ON public.diagnostic_sessions;
DROP POLICY IF EXISTS "authenticated insert" ON public.diagnostic_sessions;

-- Allow approved internal users to read/update diagnostics (admin policy already grants specific emails read)
CREATE POLICY "Approved users can read diagnostic_sessions"
ON public.diagnostic_sessions FOR SELECT TO authenticated
USING (is_approved_user(auth.uid()));

CREATE POLICY "Approved users can update diagnostic_sessions"
ON public.diagnostic_sessions FOR UPDATE TO authenticated
USING (is_approved_user(auth.uid()))
WITH CHECK (is_approved_user(auth.uid()));

-- 2) Remove overly broad SELECT on google_calendar_tokens
DROP POLICY IF EXISTS "Approved users can view all calendar tokens" ON public.google_calendar_tokens;

-- 3) Explicit owner-only SELECT on password_reset_tokens (defense in depth)
DROP POLICY IF EXISTS "No client access to password_reset_tokens" ON public.password_reset_tokens;
CREATE POLICY "No client access to password_reset_tokens"
ON public.password_reset_tokens FOR SELECT TO anon, authenticated
USING (false);

-- 4) Scope pending_invites policy to authenticated
DROP POLICY IF EXISTS "Owners can manage invites" ON public.pending_invites;
CREATE POLICY "Owners can manage invites"
ON public.pending_invites FOR ALL TO authenticated
USING (is_owner(auth.uid()))
WITH CHECK (is_owner(auth.uid()));

-- 5) Storage policies for the suggestion-screenshots bucket (currently no RLS policies on storage.objects)
-- Public bucket: anyone can read; only authenticated users can upload to their own folder; owners/managers can update/delete.
CREATE POLICY "Public read suggestion-screenshots"
ON storage.objects FOR SELECT
USING (bucket_id = 'suggestion-screenshots');

CREATE POLICY "Authenticated upload suggestion-screenshots"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'suggestion-screenshots' AND auth.uid() = owner);

CREATE POLICY "Owner update suggestion-screenshots"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'suggestion-screenshots' AND auth.uid() = owner);

CREATE POLICY "Owner or manager delete suggestion-screenshots"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'suggestion-screenshots' AND (auth.uid() = owner OR has_role(auth.uid(), 'manager'::app_role)));
