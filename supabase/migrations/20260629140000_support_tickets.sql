-- Kanban de Suporte ligado a deals do Pipedrive.
-- O time (manager/sales_rep) abre e gerencia os cards. O cliente externo enxerga
-- (read-only) apenas os tickets da própria conta, via has_client_access.
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  deal_pipedrive_id text,                  -- liga ao pipedrive_deals.pipedrive_id (busca/link do pipe)
  title text NOT NULL,
  problem text,                            -- "qual problema estamos tratando"
  needed_to_proceed text,                  -- "o que precisamos para prosseguir com o deal"
  status text NOT NULL DEFAULT 'open',     -- open | in_progress | waiting_client | resolved | closed
  priority text NOT NULL DEFAULT 'medium', -- low | medium | high | urgent
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id),
  assigned_to uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS support_tickets_client_id_idx
  ON public.support_tickets (client_id);
CREATE INDEX IF NOT EXISTS support_tickets_deal_idx
  ON public.support_tickets (deal_pipedrive_id);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- Leitura: quem tem acesso ao cliente (inclui o cliente externo via
-- client_user_assignments, e managers).
DROP POLICY IF EXISTS "support_tickets_select_by_client_access" ON public.support_tickets;
CREATE POLICY "support_tickets_select_by_client_access"
  ON public.support_tickets FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

-- Escrita: apenas staff. Managers (owner/developer herdam via has_role) em
-- qualquer cliente; sales_rep apenas nos clientes a que tem acesso. O cliente
-- externo NÃO entra aqui → permanece somente leitura.
DROP POLICY IF EXISTS "support_tickets_write_by_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_write_by_staff"
  ON public.support_tickets FOR ALL
  USING (
    public.has_role(auth.uid(), 'manager'::app_role)
    OR (
      public.has_role(auth.uid(), 'sales_rep'::app_role)
      AND public.has_client_access(auth.uid(), client_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'manager'::app_role)
    OR (
      public.has_role(auth.uid(), 'sales_rep'::app_role)
      AND public.has_client_access(auth.uid(), client_id)
    )
  );

-- updated_at automático (reusa o helper padrão do projeto).
DROP TRIGGER IF EXISTS set_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER set_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
