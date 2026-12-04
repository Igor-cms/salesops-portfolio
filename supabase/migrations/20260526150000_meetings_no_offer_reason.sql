-- Add per-meeting no-offer reason field for meeting metrics analysis
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS no_offer_reason TEXT;
