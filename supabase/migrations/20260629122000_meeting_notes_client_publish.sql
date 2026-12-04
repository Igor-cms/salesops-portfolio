-- Painel da Conta — publicação de notas de reunião para o cliente.
--
-- Problema: o cliente externo (role 'client') também passa em has_client_access
-- (via client_user_assignments), então as policies originais o deixariam ler
-- E escrever TODAS as notas, inclusive resumos internos. Aqui:
--   * client_visible: só notas publicadas aparecem para o cliente.
--   * client_summary: resumo curado opcional (cai no summary bruto se vazio).
--   * RLS reescrito: cliente só LÊ notas publicadas e NÃO escreve;
--     equipe (não-'client') mantém leitura/escrita totais.
--   * meeting_action_items vira 100% interno (cliente não lê nem escreve).

ALTER TABLE public.meeting_notes
  ADD COLUMN IF NOT EXISTS client_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS client_summary text;

-- meeting_notes: recriar policies
DROP POLICY IF EXISTS "Users can view meeting notes for assigned clients" ON public.meeting_notes;
DROP POLICY IF EXISTS "Users can manage meeting notes for assigned clients" ON public.meeting_notes;

-- Leitura: equipe vê tudo; cliente externo só o que está publicado.
CREATE POLICY "meeting_notes_select_scoped"
  ON public.meeting_notes FOR SELECT
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND (
      client_visible = true
      OR NOT public.has_role(auth.uid(), 'client'::app_role)
    )
  );

-- Escrita: somente equipe (qualquer um com acesso ao cliente que NÃO seja o
-- cliente externo). Ingestão via edge function usa service role (ignora RLS).
CREATE POLICY "meeting_notes_manage_staff"
  ON public.meeting_notes FOR ALL
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND NOT public.has_role(auth.uid(), 'client'::app_role)
  )
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id)
    AND NOT public.has_role(auth.uid(), 'client'::app_role)
  );

-- meeting_action_items: internos. Cliente externo não acessa.
DROP POLICY IF EXISTS "Users can view action items for assigned clients" ON public.meeting_action_items;
DROP POLICY IF EXISTS "Users can manage action items for assigned clients" ON public.meeting_action_items;

CREATE POLICY "meeting_action_items_staff_only"
  ON public.meeting_action_items FOR ALL
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND NOT public.has_role(auth.uid(), 'client'::app_role)
  )
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id)
    AND NOT public.has_role(auth.uid(), 'client'::app_role)
  );
