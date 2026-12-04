-- Create pending_invites table for storing invitation details
CREATE TABLE public.pending_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  full_name text,
  intended_role app_role NOT NULL,
  invited_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  accepted_at timestamp with time zone
);

-- Enable RLS
ALTER TABLE public.pending_invites ENABLE ROW LEVEL SECURITY;

-- Only owners can manage invites
CREATE POLICY "Owners can manage invites"
  ON public.pending_invites FOR ALL
  USING (is_owner(auth.uid()));

-- Update handle_new_user trigger to check for pending invites
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  pending_invite RECORD;
BEGIN
  -- Insert profile
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name');
  
  -- Check for pending invite
  SELECT * INTO pending_invite FROM public.pending_invites 
  WHERE email = NEW.email AND accepted_at IS NULL;
  
  -- If invite exists, assign the role and mark as accepted
  IF FOUND THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, pending_invite.intended_role);
    
    UPDATE public.pending_invites 
    SET accepted_at = now()
    WHERE id = pending_invite.id;
    
    -- Also update profile name if provided in invite
    IF pending_invite.full_name IS NOT NULL THEN
      UPDATE public.profiles 
      SET full_name = pending_invite.full_name
      WHERE id = NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;