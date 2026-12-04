-- Painel da Conta — Bloco F (ofertas) e Bloco G (acordos de melhoria).
-- Ambos compartilhados com o cliente: ele LÊ; só a equipe (não-'client') escreve.

-- F. Ofertas que a SalesOps pode fazer (pode referenciar um item do catálogo).
CREATE TABLE IF NOT EXISTS public.client_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  catalog_item_id uuid REFERENCES public.client_catalog_items(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  terms text,
  valid_until date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'accepted', 'expired')),
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- G. Acordos de melhoria: compromissos da SalesOps ligados a uma métrica-alvo.
CREATE TABLE IF NOT EXISTS public.improvement_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  target_metric text,
  baseline_value numeric,
  goal_value numeric,
  unit text,
  due_date date,
  owner text,
  status text NOT NULL DEFAULT 'on_track' CHECK (status IN ('on_track', 'at_risk', 'done')),
  progress_notes text,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS client_offers_client_id_idx ON public.client_offers (client_id);
CREATE INDEX IF NOT EXISTS improvement_agreements_client_id_idx ON public.improvement_agreements (client_id);

ALTER TABLE public.client_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.improvement_agreements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "offers_select_by_client_access"
  ON public.client_offers FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "offers_manage_staff"
  ON public.client_offers FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));

CREATE POLICY "agreements_select_by_client_access"
  ON public.improvement_agreements FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "agreements_manage_staff"
  ON public.improvement_agreements FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));
