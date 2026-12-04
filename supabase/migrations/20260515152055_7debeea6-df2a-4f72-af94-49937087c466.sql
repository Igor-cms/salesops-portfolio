
-- 1) Approve all existing profiles to restore platform access
UPDATE public.profiles
SET is_approved = true,
    approved_at = COALESCE(approved_at, now())
WHERE is_approved IS DISTINCT FROM true;

-- 2) Restore EXECUTE on helper functions used inside RLS policies
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.has_client_access(uuid, uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_owner(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_approved(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_user(uuid) TO authenticated, anon;
