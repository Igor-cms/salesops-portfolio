-- Rateio de custo de pessoal por cliente (para o DRE por cliente / business unit).
-- Cada linha: quanto % do custo de UMA pessoa é alocado a UM cliente, num período.
-- O que não somar 100% por pessoa é tratado como overhead/estrutura pela aplicação.
CREATE TABLE public.personnel_client_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  allocation_percent NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (allocation_percent >= 0 AND allocation_percent <= 100),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  -- Uma alocação por pessoa/cliente por data de vigência (permite versionar no tempo).
  UNIQUE(user_id, client_id, effective_from)
);

CREATE INDEX idx_personnel_client_allocations_user
  ON public.personnel_client_allocations(user_id);
CREATE INDEX idx_personnel_client_allocations_client
  ON public.personnel_client_allocations(client_id);

ALTER TABLE public.personnel_client_allocations ENABLE ROW LEVEL SECURITY;

-- Owner-only (mesma regra do resto do Financeiro).
CREATE POLICY "Owner only personnel_client_allocations"
  ON public.personnel_client_allocations FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role));

CREATE TRIGGER set_personnel_client_allocations_updated_at
  BEFORE UPDATE ON public.personnel_client_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
