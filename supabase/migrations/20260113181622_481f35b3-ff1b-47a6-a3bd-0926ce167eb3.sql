-- Remover políticas existentes
DROP POLICY IF EXISTS "Managers can manage all settings" ON daily_checkin_settings;
DROP POLICY IF EXISTS "Owners can manage all settings" ON daily_checkin_settings;

-- Recriar política para managers COM with_check
CREATE POLICY "Managers can manage all settings" 
ON daily_checkin_settings 
FOR ALL 
TO public
USING (has_role(auth.uid(), 'manager'::app_role))
WITH CHECK (has_role(auth.uid(), 'manager'::app_role));

-- Recriar política para owners COM with_check
CREATE POLICY "Owners can manage all settings" 
ON daily_checkin_settings 
FOR ALL 
TO public
USING (is_owner(auth.uid()))
WITH CHECK (is_owner(auth.uid()));