-- Painel da Conta — termos comerciais do cliente (Bloco E), registro MANUAL.
-- (A extração por IA do site fica para uma fase futura.)
-- Compartilhado com o cliente: ele LÊ; só a equipe (não-'client') escreve.

-- 1 linha por cliente: free shipping + pedido mínimo (MOQ).
CREATE TABLE IF NOT EXISTS public.client_commercial_terms (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  free_shipping_threshold numeric,
  free_shipping_notes text,
  moq_value numeric,
  moq_unit text,
  notes text,
  source_url text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Catálogo de cafés (N por cliente).
CREATE TABLE IF NOT EXISTS public.client_catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price numeric,
  origin text,
  roast text,
  url text,
  image_url text,
  in_stock boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS client_catalog_items_client_id_idx
  ON public.client_catalog_items (client_id);

ALTER TABLE public.client_commercial_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_catalog_items ENABLE ROW LEVEL SECURITY;

-- Leitura: quem tem acesso ao cliente (inclui o cliente externo).
CREATE POLICY "commercial_terms_select_by_client_access"
  ON public.client_commercial_terms FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "catalog_items_select_by_client_access"
  ON public.client_catalog_items FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

-- Escrita: equipe (com acesso ao cliente e não-'client').
CREATE POLICY "commercial_terms_manage_staff"
  ON public.client_commercial_terms FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));
CREATE POLICY "catalog_items_manage_staff"
  ON public.client_catalog_items FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));
