
-- 1. Rename columns in meetings
ALTER TABLE public.meetings RENAME COLUMN sales_rep_id TO scheduled_by_user_id;
ALTER TABLE public.meetings RENAME COLUMN booked_by_user_id TO performer_user_id;

-- 2. Rename column in rep_company_assignments
ALTER TABLE public.rep_company_assignments RENAME COLUMN sales_rep_id TO scheduled_by_user_id;

-- 3. Drop and recreate RLS policies on meetings that reference old column names
DROP POLICY IF EXISTS "Users can view meetings for their clients" ON public.meetings;
CREATE POLICY "Users can view meetings for their clients"
ON public.meetings FOR SELECT
USING (
  (EXISTS (
    SELECT 1 FROM client_user_assignments cua
    WHERE cua.client_id = meetings.client_id AND cua.user_id = auth.uid()
  ))
  OR (scheduled_by_user_id = auth.uid())
  OR (performer_user_id = auth.uid())
);

DROP POLICY IF EXISTS "Users can update their own meetings" ON public.meetings;
CREATE POLICY "Users can update their own meetings"
ON public.meetings FOR UPDATE
USING (
  (performer_user_id = auth.uid()) OR (scheduled_by_user_id = auth.uid())
);

-- 4. Update RLS policies on rep_company_assignments if they exist
DROP POLICY IF EXISTS "Users can view own rep assignments" ON public.rep_company_assignments;
CREATE POLICY "Users can view own rep assignments"
ON public.rep_company_assignments FOR SELECT
USING (scheduled_by_user_id = auth.uid() OR has_role(auth.uid(), 'manager'::app_role));

DROP POLICY IF EXISTS "Managers can manage rep assignments" ON public.rep_company_assignments;
CREATE POLICY "Managers can manage rep assignments"
ON public.rep_company_assignments FOR ALL
USING (has_role(auth.uid(), 'manager'::app_role));
