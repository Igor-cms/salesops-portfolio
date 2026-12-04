-- Create meeting_status_logs table
CREATE TABLE public.meeting_status_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by_user_id UUID REFERENCES auth.users(id),
  reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.meeting_status_logs ENABLE ROW LEVEL SECURITY;

-- Create index for faster queries
CREATE INDEX idx_meeting_status_logs_meeting_id ON public.meeting_status_logs(meeting_id);
CREATE INDEX idx_meeting_status_logs_created_at ON public.meeting_status_logs(created_at DESC);

-- RLS Policies
-- Managers can view all logs
CREATE POLICY "Managers can view all meeting status logs"
ON public.meeting_status_logs
FOR SELECT
USING (public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'owner'));

-- Sales reps can view logs of meetings they booked or are assigned to
CREATE POLICY "Sales reps can view their meeting logs"
ON public.meeting_status_logs
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = meeting_id
    AND (m.booked_by_user_id = auth.uid() OR m.sales_rep_id = auth.uid())
  )
);

-- Authenticated users can insert logs for meetings they have access to
CREATE POLICY "Users can create logs for accessible meetings"
ON public.meeting_status_logs
FOR INSERT
WITH CHECK (
  auth.uid() IS NOT NULL
  AND (
    public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'owner')
    OR EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
      AND (m.booked_by_user_id = auth.uid() OR m.sales_rep_id = auth.uid())
    )
  )
);