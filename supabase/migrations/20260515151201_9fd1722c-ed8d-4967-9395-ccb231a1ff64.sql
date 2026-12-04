
-- Lock down SECURITY DEFINER helpers from being called via PostgREST
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.has_client_access(uuid, uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.is_owner(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.is_approved(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.is_approved_user(uuid) FROM anon, authenticated, public;

-- Tighten notifications INSERT
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
CREATE POLICY "Users insert own notifications" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role));
