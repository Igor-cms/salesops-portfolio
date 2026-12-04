-- Layout do Account Portal por conta: quais SEÇÕES o cliente vê e em que ordem.
-- Espelha client_portal_kpis (que faz o mesmo para os cards de métrica). Sem
-- linha cadastrada, valem os defaults do registry src/lib/accountPortalSections.ts.
--
-- IMPORTANTE: esta tabela NÃO entra na lista deny_external_client_* — o cliente
-- externo precisa ler o próprio layout para a página montar na ordem certa.

CREATE TABLE IF NOT EXISTS public.client_portal_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  section_key text NOT NULL,
  visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, section_key)
);

CREATE INDEX IF NOT EXISTS client_portal_sections_client_id_idx
  ON public.client_portal_sections (client_id);

ALTER TABLE public.client_portal_sections ENABLE ROW LEVEL SECURITY;

-- Leitura: quem tem acesso ao cliente (inclui o cliente externo via
-- client_user_assignments, e managers).
DROP POLICY IF EXISTS "portal_sections_select_by_client_access" ON public.client_portal_sections;
CREATE POLICY "portal_sections_select_by_client_access"
  ON public.client_portal_sections FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

-- Escrita: apenas managers (owner/developer herdam via has_role).
DROP POLICY IF EXISTS "portal_sections_manage_by_managers" ON public.client_portal_sections;
CREATE POLICY "portal_sections_manage_by_managers"
  ON public.client_portal_sections FOR ALL
  USING (public.has_role(auth.uid(), 'manager'))
  WITH CHECK (public.has_role(auth.uid(), 'manager'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_portal_sections TO authenticated;
GRANT ALL ON public.client_portal_sections TO service_role;
