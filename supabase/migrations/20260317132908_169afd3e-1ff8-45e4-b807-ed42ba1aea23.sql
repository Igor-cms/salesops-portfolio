
CREATE OR REPLACE FUNCTION public.notify_author_on_suggestion_resolved()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  responder_name TEXT;
BEGIN
  -- Trigger when status changes to 'done'
  IF NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') THEN
    SELECT COALESCE(full_name, email) INTO responder_name
    FROM public.profiles WHERE id = auth.uid();

    INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
    VALUES (
      NEW.user_id,
      'suggestion_resolved',
      'Sugestão resolvida por ' || COALESCE(responder_name, 'desenvolvedor'),
      COALESCE(NEW.owner_response, LEFT(NEW.content, 200) || CASE WHEN LENGTH(NEW.content) > 200 THEN '...' ELSE '' END),
      NEW.id,
      'suggestion'
    );
  END IF;

  -- Trigger when status changes to 'in_progress'
  IF NEW.status = 'in_progress' AND (OLD.status IS DISTINCT FROM 'in_progress') THEN
    SELECT COALESCE(full_name, email) INTO responder_name
    FROM public.profiles WHERE id = auth.uid();

    INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
    VALUES (
      NEW.user_id,
      'suggestion_in_progress',
      'Sugestão em andamento por ' || COALESCE(responder_name, 'desenvolvedor'),
      COALESCE(NEW.owner_response, LEFT(NEW.content, 200) || CASE WHEN LENGTH(NEW.content) > 200 THEN '...' ELSE '' END),
      NEW.id,
      'suggestion'
    );
  END IF;

  RETURN NEW;
END;
$function$;
