
-- Create suggestion_responses table for conversation history
CREATE TABLE public.suggestion_responses (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  suggestion_id UUID NOT NULL REFERENCES public.suggestions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.suggestion_responses ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read responses for suggestions they can see
CREATE POLICY "Authenticated users can read suggestion responses"
  ON public.suggestion_responses FOR SELECT TO authenticated USING (true);

-- Authenticated users can insert their own responses
CREATE POLICY "Authenticated users can insert own responses"
  ON public.suggestion_responses FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Notify suggestion author when a response is added
CREATE OR REPLACE FUNCTION public.notify_on_suggestion_response()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  suggestion_record RECORD;
  responder_name TEXT;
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

  INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
  VALUES (
    suggestion_record.user_id,
    'suggestion_response',
    'Resposta na sua sugestão por ' || COALESCE(responder_name, 'desenvolvedor'),
    LEFT(NEW.message, 200) || CASE WHEN LENGTH(NEW.message) > 200 THEN '...' ELSE '' END,
    NEW.suggestion_id,
    'suggestion'
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_suggestion_response_notify
  AFTER INSERT ON public.suggestion_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_suggestion_response();
