
-- Create notifications table
CREATE TABLE public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'suggestion',
  title TEXT NOT NULL,
  message TEXT,
  reference_id UUID,
  reference_type TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Users can only read their own notifications
CREATE POLICY "Users can read own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Users can update (mark as read) their own notifications
CREATE POLICY "Users can update own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid());

-- Allow inserts from triggers (service role / security definer functions)
CREATE POLICY "System can insert notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Create function to notify developers on new suggestion
CREATE OR REPLACE FUNCTION public.notify_developers_on_suggestion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  dev_user RECORD;
  author_name TEXT;
  page_label TEXT;
BEGIN
  -- Get author name
  SELECT COALESCE(full_name, email) INTO author_name
  FROM public.profiles WHERE id = NEW.user_id;

  -- Map route to label
  page_label := CASE NEW.page_route
    WHEN '/' THEN 'Dashboard'
    WHEN '/planning' THEN 'Planning'
    WHEN '/pipeline' THEN 'Pipeline'
    WHEN '/calendar' THEN 'Schedule'
    WHEN '/tasks' THEN 'Tasks'
    WHEN '/team' THEN 'Team'
    WHEN '/clients' THEN 'Clients'
    WHEN '/commissions' THEN 'Commissions'
    WHEN '/chat' THEN 'AI Chat'
    WHEN '/settings' THEN 'Settings'
    ELSE NEW.page_route
  END;

  -- Insert notification for each developer/owner (except the author)
  FOR dev_user IN
    SELECT ur.user_id FROM public.user_roles ur
    WHERE ur.role IN ('developer', 'owner')
      AND ur.user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
    VALUES (
      dev_user.user_id,
      'suggestion',
      'Nova sugestão de ' || COALESCE(author_name, 'usuário'),
      LEFT(NEW.content, 200) || CASE WHEN LENGTH(NEW.content) > 200 THEN '...' ELSE '' END,
      NEW.id,
      'suggestion'
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- Create trigger
CREATE TRIGGER on_suggestion_created
  AFTER INSERT ON public.suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_developers_on_suggestion();
