-- Create table for storing meeting bookings and history
CREATE TABLE public.meetings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  booked_by_user_id UUID NOT NULL,
  sales_rep_id UUID NOT NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  guest_company TEXT NOT NULL,
  scheduled_at TIMESTAMP WITH TIME ZONE NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  timezone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  google_event_id TEXT,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;

-- Policies for meetings
CREATE POLICY "Users can view meetings for their clients"
ON public.meetings FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM client_user_assignments cua 
    WHERE cua.client_id = meetings.client_id 
    AND cua.user_id = auth.uid()
  )
  OR sales_rep_id = auth.uid()
  OR booked_by_user_id = auth.uid()
);

CREATE POLICY "Users can create meetings"
ON public.meetings FOR INSERT
WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Users can update their own meetings"
ON public.meetings FOR UPDATE
USING (
  booked_by_user_id = auth.uid() 
  OR sales_rep_id = auth.uid()
);

-- Index for faster lookups
CREATE INDEX idx_meetings_guest_email ON public.meetings(guest_email);
CREATE INDEX idx_meetings_guest_company ON public.meetings(guest_company);
CREATE INDEX idx_meetings_sales_rep_id ON public.meetings(sales_rep_id);
CREATE INDEX idx_meetings_scheduled_at ON public.meetings(scheduled_at);

-- Trigger for updated_at (using correct function name)
CREATE TRIGGER update_meetings_updated_at
BEFORE UPDATE ON public.meetings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();