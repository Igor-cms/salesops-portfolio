-- Permitir que managers vejam todas as reuniões
CREATE POLICY "Managers can view all meetings" 
ON public.meetings 
FOR SELECT 
USING (has_role(auth.uid(), 'manager'::app_role));

-- Permitir que owners vejam todas as reuniões
CREATE POLICY "Owners can view all meetings" 
ON public.meetings 
FOR SELECT 
USING (is_owner(auth.uid()));

-- Permitir que developers vejam todas as reuniões
CREATE POLICY "Developers can view all meetings" 
ON public.meetings 
FOR SELECT 
USING (has_role(auth.uid(), 'developer'::app_role));