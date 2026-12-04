-- Policy to allow managers (includes owner/developer) to delete meetings
CREATE POLICY "Managers can delete meetings"
ON public.meetings
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'manager'::app_role));