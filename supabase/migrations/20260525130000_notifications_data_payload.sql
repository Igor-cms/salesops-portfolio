-- Add a structured payload column to notifications so rich notifications can
-- carry extra context the client renders. Used by the "checkin_edited"
-- notification to store the diff (added/removed/renamed/status-changed tasks)
-- and a snapshot of the updated task list.
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS data jsonb;

-- Note: inserting a notification for another user (the check-in owner) is
-- already permitted by the existing "System can insert notifications" policy
-- (WITH CHECK (true) for authenticated). The notifications table is already
-- part of the supabase_realtime publication, so owners receive the new row in
-- realtime while logged in, and pending (is_read = false) rows surface on next
-- login.
