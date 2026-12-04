-- Copiloto: descartar card da fila sem marcar a atividade como feita.
--
-- Caso do Demo Person: a tarefa foi registrada direto no Pipedrive (não pela
-- ferramenta), então a atividade segue "aberta" e o card não some da fila.
-- Aqui a pessoa pode DESCARTAR o card: registra o item (atividade ou deal) e a
-- fila passa a escondê-lo. Nada é escrito no Pipedrive; quando o sync marcar a
-- atividade como feita, ela sai naturalmente do conjunto de abertas.

CREATE TABLE IF NOT EXISTS public.copilot_dismissed_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_kind text NOT NULL CHECK (item_kind IN ('activity', 'deal')),
  pipedrive_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, user_id, item_kind, pipedrive_id)
);

ALTER TABLE public.copilot_dismissed_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "copilot_dismissed_manage_own" ON public.copilot_dismissed_items;
CREATE POLICY "copilot_dismissed_manage_own" ON public.copilot_dismissed_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role));
