CREATE OR REPLACE FUNCTION public.notify_owner_on_developer_checkout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  owner_user RECORD;
  dev_name TEXT;
  client_name TEXT;
BEGIN
  IF OLD.checkout_at IS NOT NULL OR NEW.checkout_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = NEW.user_id AND role = 'developer') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(full_name, email) INTO dev_name FROM public.profiles WHERE id = NEW.user_id;
  SELECT name INTO client_name FROM public.clients WHERE id = NEW.client_id;

  FOR owner_user IN
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'owner'
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
    VALUES (
      owner_user.user_id,
      'developer_checkout',
      'Check-out de ' || COALESCE(dev_name, 'desenvolvedor'),
      'Checkout registrado para ' || COALESCE(client_name, 'cliente') || ' em ' || NEW.log_date,
      NEW.id,
      'checkin_log'
    );
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_developer_checkout
  AFTER UPDATE ON public.daily_checkin_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_owner_on_developer_checkout();