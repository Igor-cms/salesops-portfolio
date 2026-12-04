-- Create suggestions table
CREATE TABLE public.suggestions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  page_route TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'future', 'rejected')),
  owner_response TEXT,
  owner_responded_at TIMESTAMP WITH TIME ZONE,
  user_reply TEXT,
  user_replied_at TIMESTAMP WITH TIME ZONE,
  goal_achieved BOOLEAN,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;

-- Users can view their own suggestions
CREATE POLICY "Users can view own suggestions"
ON public.suggestions
FOR SELECT
USING (auth.uid() = user_id);

-- Users can create their own suggestions
CREATE POLICY "Users can create suggestions"
ON public.suggestions
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Users can update their own suggestions (for replies)
CREATE POLICY "Users can update own suggestions"
ON public.suggestions
FOR UPDATE
USING (auth.uid() = user_id);

-- Owner can view all suggestions
CREATE POLICY "Owner can view all suggestions"
ON public.suggestions
FOR SELECT
USING (is_owner(auth.uid()));

-- Owner can update all suggestions (for responses)
CREATE POLICY "Owner can update all suggestions"
ON public.suggestions
FOR UPDATE
USING (is_owner(auth.uid()));

-- Create trigger for updated_at
CREATE TRIGGER update_suggestions_updated_at
BEFORE UPDATE ON public.suggestions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

-- Create index for faster queries
CREATE INDEX idx_suggestions_user_id ON public.suggestions(user_id);
CREATE INDEX idx_suggestions_status ON public.suggestions(status);