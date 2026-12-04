-- Resolução de impedimentos pelo responsável.
--
-- O impedimento é registrado na Reunião Diária com um dono (owner_user_id). O
-- responsável precisa: (1) ver os impedimentos atribuídos a ele — mesmo de
-- contas que ele não acessa — e (2) registrar COMO resolveu.

ALTER TABLE public.impediments
  ADD COLUMN IF NOT EXISTS resolution_note TEXT,
  ADD COLUMN IF NOT EXISTS resolved_by UUID;

-- O responsável enxerga e resolve os impedimentos dele independentemente de
-- has_client_access (o dono pode ser de outra área: financeiro, gestor, etc.).
DROP POLICY IF EXISTS "Owner can view assigned impediments" ON public.impediments;
CREATE POLICY "Owner can view assigned impediments"
  ON public.impediments FOR SELECT
  USING (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "Owner can resolve assigned impediments" ON public.impediments;
CREATE POLICY "Owner can resolve assigned impediments"
  ON public.impediments FOR UPDATE
  USING (owner_user_id = auth.uid());
