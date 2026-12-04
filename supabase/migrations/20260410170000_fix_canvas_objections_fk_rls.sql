-- Fix canvas_objections: add missing FK, enable RLS, and recreate policies
-- The table was created without constraints due to out-of-migration-flow changes.

-- 1. Add FK from created_by to profiles (required for PostgREST join in CanvasObjectionLibrary)
DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.canvas_objections'::regclass
      AND conname = 'canvas_objections_created_by_fkey'
      AND contype = 'f'
      AND confrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.canvas_objections
      ADD CONSTRAINT canvas_objections_created_by_fkey
      FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END
$migration$;

-- 2. Enable RLS (was disabled outside migration flow)
ALTER TABLE public.canvas_objections ENABLE ROW LEVEL SECURITY;

-- 3. Recreate policies (do not exist in DB despite migration history)
DROP POLICY IF EXISTS "Users can view objections" ON public.canvas_objections;
DROP POLICY IF EXISTS "Managers and reps can manage objections" ON public.canvas_objections;

-- Note: client_id is stored as text but has_client_access expects uuid, so cast is required
CREATE POLICY "Users can view objections" ON public.canvas_objections
  FOR SELECT USING (has_client_access(auth.uid(), client_id::uuid));

CREATE POLICY "Managers and reps can manage objections" ON public.canvas_objections
  FOR ALL USING (
    has_client_access(auth.uid(), client_id::uuid)
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  ) WITH CHECK (
    has_client_access(auth.uid(), client_id::uuid)
    AND (has_role(auth.uid(), 'manager') OR has_role(auth.uid(), 'sales_rep'))
  );
