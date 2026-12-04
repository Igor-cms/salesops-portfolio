CREATE TABLE public.contract_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text,
  contract_type text,
  contratada_nome text,
  contratada_cnpj text,
  contratada_endereco text,
  valor_mensal numeric,
  data_inicio date,
  cidade_assinatura text,
  data_assinatura date,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contract_drafts TO authenticated;
GRANT ALL ON public.contract_drafts TO service_role;

ALTER TABLE public.contract_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage contract drafts"
ON public.contract_drafts FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'owner'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role));

CREATE TRIGGER contract_drafts_updated_at
BEFORE UPDATE ON public.contract_drafts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();