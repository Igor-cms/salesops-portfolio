UPDATE daily_checkin_settings
SET checkin_enabled = 'false'
WHERE user_id IN (
  SELECT p.id FROM profiles p
  WHERE NOT EXISTS (
    SELECT 1 FROM user_roles ur
    WHERE ur.user_id = p.id
      AND ur.role IN ('sales_rep', 'developer')
  )
);