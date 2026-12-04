-- "Foco do dia": o gestor sinaliza onde o SDR/AE deve atacar naquele dia, e o
-- Copiloto abre já nesse recorte.
--
-- Duas formas de definir o alvo, porque as duas aparecem na prática:
--   1. por FILTRO (funil + etapas) — "hoje é Waiting for 1st order";
--   2. por LISTA de deals escolhidos a dedo — "estas 12 contas".
-- Se houver lista, ela manda; senão vale o filtro.
--
-- target_user_id nulo = foco vale para todo mundo da conta.

CREATE TABLE IF NOT EXISTS public.copilot_focus_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  focus_date date NOT NULL DEFAULT CURRENT_DATE,
  title text NOT NULL,
  note text,
  pipeline_id text,
  stage_ids text[] NOT NULL DEFAULT '{}',
  deal_pipedrive_ids text[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS copilot_focus_por_pessoa_idx
  ON public.copilot_focus_lists (client_id, target_user_id, focus_date)
  WHERE target_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS copilot_focus_geral_idx
  ON public.copilot_focus_lists (client_id, focus_date)
  WHERE target_user_id IS NULL;

ALTER TABLE public.copilot_focus_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "focus_select_by_client_access" ON public.copilot_focus_lists;
CREATE POLICY "focus_select_by_client_access"
  ON public.copilot_focus_lists FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

DROP POLICY IF EXISTS "focus_manage_by_managers" ON public.copilot_focus_lists;
CREATE POLICY "focus_manage_by_managers"
  ON public.copilot_focus_lists FOR ALL
  USING (public.has_role(auth.uid(), 'manager'))
  WITH CHECK (public.has_role(auth.uid(), 'manager'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.copilot_focus_lists TO authenticated;
