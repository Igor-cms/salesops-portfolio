ALTER TABLE public.suggestions
  DROP CONSTRAINT IF EXISTS suggestions_user_id_fkey;

ALTER TABLE public.suggestions
  ADD CONSTRAINT suggestions_user_id_fkey
  FOREIGN KEY (user_id)
  REFERENCES public.profiles(id)
  ON DELETE CASCADE;

NOTIFY pgrst, 'reload schema';