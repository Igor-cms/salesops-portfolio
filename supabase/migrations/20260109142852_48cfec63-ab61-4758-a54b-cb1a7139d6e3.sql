-- Drop existing policies that only check for owner
DROP POLICY IF EXISTS "Owner can view all suggestions" ON suggestions;
DROP POLICY IF EXISTS "Owner can update all suggestions" ON suggestions;

-- Create new policies that include both owner and developer roles
CREATE POLICY "Owner and Developer can view all suggestions" 
  ON suggestions 
  FOR SELECT 
  USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'));

CREATE POLICY "Owner and Developer can update all suggestions" 
  ON suggestions 
  FOR UPDATE 
  USING (is_owner(auth.uid()) OR has_role(auth.uid(), 'developer'));