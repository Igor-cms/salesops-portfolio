-- Copiloto de Vendas — Fase 1 (fundação). Ver docs/copiloto-vendas.md.
-- Brand voice por conta + capturas de conversa + sugestões da IA + bucket privado.

-- 1) Brand voice: 1 linha por cliente, curada no Canvas de Vendas.
CREATE TABLE IF NOT EXISTS public.client_brand_voice (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  tone text,
  voice_description text,
  dos text[] NOT NULL DEFAULT '{}',
  donts text[] NOT NULL DEFAULT '{}',
  example_messages jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{channel, text}]
  language text NOT NULL DEFAULT 'pt-BR',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Capturas de conversa (print ou texto colado), processadas em background.
CREATE TABLE IF NOT EXISTS public.copilot_captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('image', 'text')),
  channel text CHECK (channel IN ('instagram', 'whatsapp', 'email', 'other')),
  raw_text text,
  image_path text, -- caminho no bucket copilot-captures ({user_id}/{id}.png)
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'ready', 'needs_match', 'error')),
  matched_person_pipedrive_id text,
  matched_deal_pipedrive_id text,
  match_confidence numeric,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS copilot_captures_user_status_idx
  ON public.copilot_captures (user_id, status);
CREATE INDEX IF NOT EXISTS copilot_captures_client_idx
  ON public.copilot_captures (client_id, created_at DESC);

-- 3) Sugestões da IA (por captura ou por atividade da fila). Escrita no
--    Pipedrive só acontece via copilot-commit após confirmação humana.
CREATE TABLE IF NOT EXISTS public.copilot_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  capture_id uuid REFERENCES public.copilot_captures(id) ON DELETE SET NULL,
  deal_pipedrive_id text,
  activity_pipedrive_id text,
  situation_summary text,
  suggested_message text,
  next_activity jsonb, -- {type, subject, due_date, due_time}
  suggested_stage_id text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'accepted', 'edited_accepted', 'dismissed')),
  final_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS copilot_suggestions_user_status_idx
  ON public.copilot_suggestions (user_id, status);
CREATE INDEX IF NOT EXISTS copilot_suggestions_deal_idx
  ON public.copilot_suggestions (client_id, deal_pipedrive_id);

ALTER TABLE public.client_brand_voice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_suggestions ENABLE ROW LEVEL SECURITY;

-- Brand voice: equipe com acesso ao cliente lê; equipe (não-'client') escreve.
CREATE POLICY "brand_voice_select_by_client_access"
  ON public.client_brand_voice FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "brand_voice_manage_staff"
  ON public.client_brand_voice FOR ALL
  USING (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role))
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND NOT public.has_role(auth.uid(), 'client'::app_role));

-- Capturas/sugestões: o autor vê as suas; manager vê as do cliente.
CREATE POLICY "copilot_captures_select_own_or_manager"
  ON public.copilot_captures FOR SELECT
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  );
CREATE POLICY "copilot_captures_insert_own"
  ON public.copilot_captures FOR INSERT
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND user_id = auth.uid());
CREATE POLICY "copilot_captures_update_own_or_manager"
  ON public.copilot_captures FOR UPDATE
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  );
CREATE POLICY "copilot_captures_delete_own"
  ON public.copilot_captures FOR DELETE
  USING (user_id = auth.uid());

CREATE POLICY "copilot_suggestions_select_own_or_manager"
  ON public.copilot_suggestions FOR SELECT
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  );
CREATE POLICY "copilot_suggestions_insert_own"
  ON public.copilot_suggestions FOR INSERT
  WITH CHECK (public.has_client_access(auth.uid(), client_id) AND user_id = auth.uid());
CREATE POLICY "copilot_suggestions_update_own_or_manager"
  ON public.copilot_suggestions FOR UPDATE
  USING (
    public.has_client_access(auth.uid(), client_id)
    AND (user_id = auth.uid() OR public.has_role(auth.uid(), 'manager'::app_role))
  );

-- Hardening: cliente externo (role 'client') nunca acessa nada do copiloto —
-- mesmo padrão RESTRICTIVE do portal (20260629125000).
DO $do$
DECLARE
  t text;
  pol text;
  tables text[] := ARRAY['client_brand_voice', 'copilot_captures', 'copilot_suggestions'];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    pol := 'deny_external_client_' || t;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL USING (NOT public.is_external_client(auth.uid())) WITH CHECK (NOT public.is_external_client(auth.uid()))',
      pol, t
    );
  END LOOP;
END
$do$;

-- Bucket PRIVADO para prints de conversa (path {user_id}/{capture_id}.png).
-- Diferente do suggestion-screenshots, que é público.
INSERT INTO storage.buckets (id, name, public)
VALUES ('copilot-captures', 'copilot-captures', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "copilot_captures_upload_own_folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'copilot-captures'
  AND auth.uid()::text = (storage.foldername(name))[1]
  AND NOT public.is_external_client(auth.uid())
);

CREATE POLICY "copilot_captures_read_own_or_manager"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'copilot-captures'
  AND (
    auth.uid()::text = (storage.foldername(name))[1]
    OR public.has_role(auth.uid(), 'manager'::app_role)
  )
);

CREATE POLICY "copilot_captures_delete_own"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'copilot-captures'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
