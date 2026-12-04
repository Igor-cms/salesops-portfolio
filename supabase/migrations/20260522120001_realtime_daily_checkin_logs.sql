-- Enable realtime for daily_checkin_logs so the auto check-in popup manager
-- can refresh its cached "needs check-in" state immediately when a check-in is
-- recorded (e.g. an early manual check-in from the logs page or another tab/device).
ALTER TABLE public.daily_checkin_logs REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_checkin_logs;
