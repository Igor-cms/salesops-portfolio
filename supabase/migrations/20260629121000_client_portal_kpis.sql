-- Painel da Conta — config de visibilidade dos KPIs por cliente.
-- A equipe (manager) liga/desliga quais KPIs o cliente vê. Sem linha = usa o
-- default do registry no front (src/lib/accountPortalKpis.ts).
CREATE TABLE IF NOT EXISTS public.client_portal_kpis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  kpi_key text NOT NULL,
  visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, kpi_key)
);

CREATE INDEX IF NOT EXISTS client_portal_kpis_client_id_idx
  ON public.client_portal_kpis (client_id);

ALTER TABLE public.client_portal_kpis ENABLE ROW LEVEL SECURITY;

-- Leitura: quem tem acesso ao cliente (inclui o cliente externo via
-- client_user_assignments, e managers).
CREATE POLICY "portal_kpis_select_by_client_access"
  ON public.client_portal_kpis FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

-- Escrita: apenas managers (owner/developer herdam via has_role).
CREATE POLICY "portal_kpis_manage_by_managers"
  ON public.client_portal_kpis FOR ALL
  USING (public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role));
