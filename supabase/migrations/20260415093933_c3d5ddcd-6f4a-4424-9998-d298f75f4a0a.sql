ALTER TABLE public.daily_checkin_settings
  ADD CONSTRAINT daily_checkin_settings_client_id_fkey
  FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;

ALTER TABLE public.daily_checkin_logs
  ADD CONSTRAINT daily_checkin_logs_client_id_fkey
  FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;