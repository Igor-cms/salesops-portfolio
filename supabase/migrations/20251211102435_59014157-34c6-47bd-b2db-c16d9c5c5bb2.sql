-- Add invite_link column to pending_invites table
ALTER TABLE public.pending_invites ADD COLUMN IF NOT EXISTS invite_link text;