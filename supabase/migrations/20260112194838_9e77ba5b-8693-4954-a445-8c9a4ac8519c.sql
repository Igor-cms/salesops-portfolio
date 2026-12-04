-- Adicionar coluna is_private (default: false = público)
ALTER TABLE public.pdi_manager_feedback 
ADD COLUMN is_private BOOLEAN NOT NULL DEFAULT false;

-- Remover política de SELECT existente
DROP POLICY IF EXISTS "Authenticated can view feedback" ON public.pdi_manager_feedback;

-- Feedbacks públicos: todos autenticados podem ver
-- Feedbacks privados: apenas managers/owners/developers podem ver
CREATE POLICY "Users can view public feedback or private if manager"
ON public.pdi_manager_feedback
FOR SELECT
TO authenticated
USING (
  is_private = false 
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR public.has_role(auth.uid(), 'owner'::app_role)
  OR public.has_role(auth.uid(), 'developer'::app_role)
);