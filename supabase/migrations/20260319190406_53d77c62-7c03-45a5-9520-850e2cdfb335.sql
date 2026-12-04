-- Update the function to handle both INSERT and UPDATE
CREATE OR REPLACE FUNCTION public.notify_on_suggestion_response()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  suggestion_record RECORD;
  responder_name TEXT;
  notification_title TEXT;
BEGIN
  -- Get the suggestion
  SELECT * INTO suggestion_record FROM public.suggestions WHERE id = NEW.suggestion_id;
  
  -- Don't notify if the responder is the suggestion author
  IF suggestion_record.user_id = NEW.user_id THEN
    RETURN NEW;
  END IF;

  -- Get responder name
  SELECT COALESCE(full_name, email) INTO responder_name
  FROM public.profiles WHERE id = NEW.user_id;

  -- Different title for insert vs update
  IF TG_OP = 'UPDATE' THEN
    notification_title := 'Comentário editado por ' || COALESCE(responder_name, 'desenvolvedor');
  ELSE
    notification_title := 'Resposta na sua sugestão por ' || COALESCE(responder_name, 'desenvolvedor');
  END IF;

  INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
  VALUES (
    suggestion_record.user_id,
    'suggestion_response',
    notification_title,
    LEFT(NEW.message, 200) || CASE WHEN LENGTH(NEW.message) > 200 THEN '...' ELSE '' END,
    NEW.suggestion_id,
    'suggestion'
  );

  RETURN NEW;
END;
$function$;

-- Drop the old INSERT-only trigger
DROP TRIGGER IF EXISTS on_suggestion_response_notify ON public.suggestion_responses;

-- Create new trigger for both INSERT and UPDATE
CREATE TRIGGER on_suggestion_response_notify
  AFTER INSERT OR UPDATE ON public.suggestion_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_suggestion_response();