-- Allow users to view clients where they have checkin enabled
-- This makes check-in independent of client_user_assignments
CREATE POLICY "Users can view clients where they have checkin enabled"
ON clients FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM daily_checkin_settings dcs
    WHERE dcs.client_id = clients.id
    AND dcs.user_id = auth.uid()
    AND dcs.checkin_enabled = true
  )
);