-- Coach do CRM: histórico retomável + assinatura de e-mail por pessoa/conta.
--
-- O chat do Coach era stateless (histórico só no front, perdido ao fechar).
-- Agora cada conversa é uma thread persistida, para retomar depois.
--
-- A assinatura é por (usuário, conta): o mesmo vendedor assina como Northstar
-- numa conta e como Harbor em outra, então não pode viver no perfil.

CREATE TABLE IF NOT EXISTS public.copilot_coach_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS coach_threads_lookup_idx
  ON public.copilot_coach_threads (client_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.copilot_coach_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.copilot_coach_threads(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  tools_used text[] NOT NULL DEFAULT '{}',
  -- Mudanças que o Coach propôs nesta resposta (aplicadas ou não).
  proposals jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS coach_messages_thread_idx
  ON public.copilot_coach_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS public.copilot_email_signatures (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  signature text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, client_id)
);

ALTER TABLE public.copilot_coach_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_coach_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_email_signatures ENABLE ROW LEVEL SECURITY;

-- Conversa é pessoal: cada um enxerga a sua.
DROP POLICY IF EXISTS "coach_threads_own" ON public.copilot_coach_threads;
CREATE POLICY "coach_threads_own" ON public.copilot_coach_threads FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "coach_messages_own" ON public.copilot_coach_messages;
CREATE POLICY "coach_messages_own" ON public.copilot_coach_messages FOR ALL
  USING (EXISTS (SELECT 1 FROM public.copilot_coach_threads t
                 WHERE t.id = thread_id AND t.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.copilot_coach_threads t
                      WHERE t.id = thread_id AND t.user_id = auth.uid()));

DROP POLICY IF EXISTS "email_signature_own" ON public.copilot_email_signatures;
CREATE POLICY "email_signature_own" ON public.copilot_email_signatures FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- O copilot-suggest roda com service_role e precisa ler a assinatura de quem
-- vai enviar; leitura adicional para managers acompanharem.
DROP POLICY IF EXISTS "email_signature_managers_read" ON public.copilot_email_signatures;
CREATE POLICY "email_signature_managers_read" ON public.copilot_email_signatures FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.copilot_coach_threads TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.copilot_coach_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.copilot_email_signatures TO authenticated;
