-- ============================================================================
-- REPLICA COMPLETA DO PIPEDRIVE
--
-- Objetivo: o banco passa a ser uma replica fiel de cada conta Pipedrive, de
-- forma que seja possivel sair do Pipedrive no futuro sem perda de dados.
--
-- O que esta migration faz:
--   1. Novas tabelas-espelho: pipedrive_persons, pipedrive_notes,
--      pipedrive_users, pipedrive_fields (definicoes de campos, inclusive
--      customizados), pipedrive_leads, pipedrive_files (metadados),
--      pipedrive_products.
--   2. Enriquece as tabelas existentes (deals, organizations, activities) com
--      as colunas que a API retorna e hoje sao descartadas, mais duas colunas
--      de seguro em TODA tabela-espelho:
--        - raw JSONB: payload integro da API (nada se perde, mesmo o que
--          ainda nao foi modelado);
--        - custom_fields JSONB: somente as chaves de campos customizados
--          (hash hex de 40 chars), interpretaveis via pipedrive_fields.
--   3. Sync de SAIDA (banco -> Pipedrive): tabela pipedrive_outbox + trigger
--      que captura UPDATEs feitos localmente (fora do sync) e enfileira o
--      diff para o worker pipedrive-push-outbox empurrar para a API.
--
-- Deteccao de origem (anti-loop): todo write vindo do Pipedrive (sync
-- incremental, full sync, webhook, worker pos-push) sempre atualiza
-- pipedrive_update_time. Um UPDATE que NAO muda pipedrive_update_time so pode
-- ser uma edicao local -> vai para a outbox. O echo do webhook/sync que volta
-- do Pipedrive muda pipedrive_update_time -> nao re-enfileira. Sem loop.
--
-- Colunas derivadas (stage, label, status, won_date/won_time) ficam FORA da
-- lista de colunas vigiadas pelo trigger: sao snapshots calculados no sync e
-- nao devem ser empurrados de volta. Mudanca de status (won/lost) continua
-- indo pela edge function pipedrive-deal (update_status), como hoje.
--
-- DELETEs locais NAO sao propagados pela outbox de proposito: a reconciliacao
-- do full sync tambem deleta linhas (orfaos) e o trigger nao tem como
-- distinguir as duas origens. Deletar no Pipedrive continua sendo acao
-- explicita via edge functions (pipedrive-deal / pipedrive-activity /
-- pipedrive-notes). INSERTs locais idem (nao existe pipedrive_id antes do
-- create na API).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PERSONS (contatos)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_persons (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  name TEXT,
  first_name TEXT,
  last_name TEXT,
  -- arrays [{label,value,primary}] como a API devolve; primary_* desnormalizado
  emails JSONB,
  phones JSONB,
  primary_email TEXT,
  primary_phone TEXT,
  org_pipedrive_id TEXT,
  owner_id TEXT,
  owner_email TEXT,
  label_ids TEXT,
  label TEXT,
  visible_to TEXT,
  marketing_status TEXT,
  open_deals_count INTEGER DEFAULT 0,
  won_deals_count INTEGER DEFAULT 0,
  lost_deals_count INTEGER DEFAULT 0,
  activities_count INTEGER DEFAULT 0,
  notes_count INTEGER DEFAULT 0,
  next_activity_date DATE,
  last_activity_date DATE,
  active_flag BOOLEAN DEFAULT true,
  custom_fields JSONB,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

CREATE INDEX IF NOT EXISTS idx_pipedrive_persons_client_org
  ON public.pipedrive_persons (client_id, org_pipedrive_id);
CREATE INDEX IF NOT EXISTS idx_pipedrive_persons_client_update_time
  ON public.pipedrive_persons (client_id, pipedrive_update_time DESC);

ALTER TABLE public.pipedrive_persons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage persons"
  ON public.pipedrive_persons FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view persons for assigned clients"
  ON public.pipedrive_persons FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_persons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. NOTES — hoje sao apenas proxy (CRUD direto na API, nada persistido).
--    Passam a ser espelhadas; o conteudo comercial mais valioso do CRM.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_notes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  content TEXT,                -- HTML, como a API devolve
  deal_pipedrive_id TEXT,
  person_pipedrive_id TEXT,
  org_pipedrive_id TEXT,
  lead_pipedrive_id TEXT,
  user_id TEXT,                -- autor (id de usuario no Pipedrive)
  user_name TEXT,
  pinned_to_deal BOOLEAN DEFAULT false,
  pinned_to_person BOOLEAN DEFAULT false,
  pinned_to_organization BOOLEAN DEFAULT false,
  pinned_to_lead BOOLEAN DEFAULT false,
  active_flag BOOLEAN DEFAULT true,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

CREATE INDEX IF NOT EXISTS idx_pipedrive_notes_client_deal
  ON public.pipedrive_notes (client_id, deal_pipedrive_id);
CREATE INDEX IF NOT EXISTS idx_pipedrive_notes_client_person
  ON public.pipedrive_notes (client_id, person_pipedrive_id);
CREATE INDEX IF NOT EXISTS idx_pipedrive_notes_client_org
  ON public.pipedrive_notes (client_id, org_pipedrive_id);

ALTER TABLE public.pipedrive_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage notes"
  ON public.pipedrive_notes FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view notes for assigned clients"
  ON public.pipedrive_notes FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. USERS (usuarios do Pipedrive) — hoje so existe owner_email desnormalizado;
--    se o usuario troca de e-mail ou e desativado, o vinculo historico quebra.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_users (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  name TEXT,
  email TEXT,
  active_flag BOOLEAN DEFAULT true,
  is_admin BOOLEAN DEFAULT false,
  icon_url TEXT,
  timezone_name TEXT,
  last_login TIMESTAMPTZ,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

ALTER TABLE public.pipedrive_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage pipedrive users"
  ON public.pipedrive_users FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view pipedrive users for assigned clients"
  ON public.pipedrive_users FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. FIELDS — definicoes de campos por entidade (inclusive customizados).
--    Generaliza o que pipedrive_deal_labels ja faz so para labels: cada
--    cliente tem campos customizados proprios (chave hex de 40 chars) e esta
--    tabela permite interpretar custom_fields/raw sem migration por cliente.
--    Identidade natural: (client_id, entity, field_key).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_fields (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,        -- 'deal' | 'person' | 'organization' | 'activity' | 'product'
  field_key TEXT NOT NULL,     -- ex 'label' ou hash hex de 40 chars
  pipedrive_id TEXT,           -- id numerico do campo na API
  name TEXT,
  field_type TEXT,             -- varchar, enum, set, monetary, date, ...
  options JSONB,               -- [{id,label,color}] para enum/set
  is_custom BOOLEAN DEFAULT false,
  active_flag BOOLEAN DEFAULT true,
  order_nr INTEGER,
  raw JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, entity, field_key)
);

ALTER TABLE public.pipedrive_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage pipedrive fields"
  ON public.pipedrive_fields FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view pipedrive fields for assigned clients"
  ON public.pipedrive_fields FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_fields
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. LEADS — inbox de leads (entidade separada de deals na API).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_leads (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,  -- leads usam UUID na API
  title TEXT,
  owner_id TEXT,
  person_pipedrive_id TEXT,
  org_pipedrive_id TEXT,
  amount NUMERIC,
  currency TEXT,
  expected_close_date DATE,
  label_ids JSONB,             -- labels de lead sao UUIDs (array)
  source_name TEXT,
  origin TEXT,
  channel TEXT,
  was_seen BOOLEAN DEFAULT false,
  is_archived BOOLEAN DEFAULT false,
  custom_fields JSONB,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

ALTER TABLE public.pipedrive_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage leads"
  ON public.pipedrive_leads FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view leads for assigned clients"
  ON public.pipedrive_leads FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. FILES — metadados de anexos. O binario continua no Pipedrive por ora;
--    a coluna url permite baixar depois (decisao separada de storage).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_files (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  file_name TEXT,
  file_type TEXT,
  file_size BIGINT,
  url TEXT,
  remote_location TEXT,        -- ex 'googledrive' quando o arquivo e externo
  deal_pipedrive_id TEXT,
  person_pipedrive_id TEXT,
  org_pipedrive_id TEXT,
  activity_pipedrive_id TEXT,
  lead_pipedrive_id TEXT,
  active_flag BOOLEAN DEFAULT true,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

CREATE INDEX IF NOT EXISTS idx_pipedrive_files_client_deal
  ON public.pipedrive_files (client_id, deal_pipedrive_id);

ALTER TABLE public.pipedrive_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage files"
  ON public.pipedrive_files FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view files for assigned clients"
  ON public.pipedrive_files FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. PRODUCTS — catalogo de produtos (quando o cliente usa).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,
  name TEXT,
  code TEXT,
  unit TEXT,
  prices JSONB,                -- [{currency, price, cost, overhead_cost}]
  owner_id TEXT,
  visible_to TEXT,
  active_flag BOOLEAN DEFAULT true,
  custom_fields JSONB,
  raw JSONB,
  pipedrive_add_time TIMESTAMPTZ,
  pipedrive_update_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

ALTER TABLE public.pipedrive_products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage products"
  ON public.pipedrive_products FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view products for assigned clients"
  ON public.pipedrive_products FOR SELECT
  USING (has_client_access(auth.uid(), client_id));
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. ENRIQUECIMENTO das tabelas existentes
-- ----------------------------------------------------------------------------

-- DEALS: campos que a API retorna e hoje sao descartados. owner_id/person/
-- creator passam a guardar o ID (estavel) alem do e-mail/nome desnormalizado.
ALTER TABLE public.pipedrive_deals
  ADD COLUMN IF NOT EXISTS lost_reason TEXT,
  ADD COLUMN IF NOT EXISTS lost_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS close_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS probability NUMERIC,
  ADD COLUMN IF NOT EXISTS visible_to TEXT,
  ADD COLUMN IF NOT EXISTS owner_id TEXT,
  ADD COLUMN IF NOT EXISTS owner_name TEXT,
  ADD COLUMN IF NOT EXISTS person_pipedrive_id TEXT,
  ADD COLUMN IF NOT EXISTS creator_user_id TEXT,
  ADD COLUMN IF NOT EXISTS next_activity_date DATE,
  ADD COLUMN IF NOT EXISTS last_activity_date DATE,
  ADD COLUMN IF NOT EXISTS custom_fields JSONB,
  ADD COLUMN IF NOT EXISTS raw JSONB;

CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_client_person
  ON public.pipedrive_deals (client_id, person_pipedrive_id);

-- ORGANIZATIONS
ALTER TABLE public.pipedrive_organizations
  ADD COLUMN IF NOT EXISTS owner_id TEXT,
  ADD COLUMN IF NOT EXISTS label_ids TEXT,
  ADD COLUMN IF NOT EXISTS label TEXT,
  ADD COLUMN IF NOT EXISTS visible_to TEXT,
  ADD COLUMN IF NOT EXISTS active_flag BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS custom_fields JSONB,
  ADD COLUMN IF NOT EXISTS raw JSONB;

-- ACTIVITIES: a tabela atual descarta o corpo (note), horario, duracao,
-- participantes e os vinculos com person/org. pipedrive_update_time tambem e
-- pre-requisito da deteccao de origem da outbox.
ALTER TABLE public.pipedrive_activities
  ADD COLUMN IF NOT EXISTS due_time TEXT,
  ADD COLUMN IF NOT EXISTS duration TEXT,
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS public_description TEXT,
  ADD COLUMN IF NOT EXISTS location TEXT,
  ADD COLUMN IF NOT EXISTS person_pipedrive_id TEXT,
  ADD COLUMN IF NOT EXISTS org_pipedrive_id TEXT,
  ADD COLUMN IF NOT EXISTS owner_id TEXT,
  ADD COLUMN IF NOT EXISTS busy_flag BOOLEAN,
  ADD COLUMN IF NOT EXISTS marked_as_done_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS active_flag BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS participants JSONB,
  ADD COLUMN IF NOT EXISTS attendees JSONB,
  ADD COLUMN IF NOT EXISTS raw JSONB,
  ADD COLUMN IF NOT EXISTS pipedrive_add_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pipedrive_update_time TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_pipedrive_activities_client_deal
  ON public.pipedrive_activities (client_id, deal_pipedrive_id);

-- ----------------------------------------------------------------------------
-- 9. OUTBOX (banco -> Pipedrive)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pipedrive_outbox (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,        -- 'deal' | 'person' | 'organization' | 'activity' | 'note'
  pipedrive_id TEXT NOT NULL,
  operation TEXT NOT NULL DEFAULT 'update',
  changed JSONB NOT NULL,      -- {coluna: novo_valor} so das colunas alteradas
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | processing | done | error | skipped
  attempts INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pipedrive_outbox_pending
  ON public.pipedrive_outbox (status, created_at)
  WHERE status IN ('pending', 'error');
CREATE INDEX IF NOT EXISTS idx_pipedrive_outbox_client
  ON public.pipedrive_outbox (client_id, created_at DESC);

ALTER TABLE public.pipedrive_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers can manage outbox"
  ON public.pipedrive_outbox FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Users can view outbox for assigned clients"
  ON public.pipedrive_outbox FOR SELECT
  USING (has_client_access(auth.uid(), client_id));

-- Trigger generico de captura. Args: TG_ARGV[0] = entidade, TG_ARGV[1] = CSV
-- de colunas vigiadas. Regra anti-loop documentada no cabecalho: UPDATE que
-- muda pipedrive_update_time veio do sync -> ignora; o resto e edicao local.
CREATE OR REPLACE FUNCTION public.pipedrive_outbox_capture()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  entity TEXT := TG_ARGV[0];
  watched TEXT[] := string_to_array(TG_ARGV[1], ',');
  old_j JSONB := to_jsonb(OLD);
  new_j JSONB := to_jsonb(NEW);
  diff JSONB := '{}'::jsonb;
  col TEXT;
BEGIN
  -- pipedrive_organizations guarda o timestamp da API em update_time; as demais
  -- tabelas em pipedrive_update_time. Qualquer um dos dois mudando = write do
  -- sync (Pipedrive -> banco); nao ecoar de volta.
  IF new_j->'pipedrive_update_time' IS DISTINCT FROM old_j->'pipedrive_update_time'
     OR new_j->'update_time' IS DISTINCT FROM old_j->'update_time' THEN
    RETURN NEW;
  END IF;
  FOREACH col IN ARRAY watched LOOP
    IF new_j->col IS DISTINCT FROM old_j->col THEN
      diff := diff || jsonb_build_object(col, new_j->col);
    END IF;
  END LOOP;
  IF diff = '{}'::jsonb THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.pipedrive_outbox (client_id, entity, pipedrive_id, operation, changed)
  VALUES (NEW.client_id, entity, NEW.pipedrive_id, 'update', diff);
  RETURN NEW;
END;
$$;

-- Colunas vigiadas por tabela. Derivadas (stage, label, status, won_*) ficam
-- de fora: o canal de escrita delas e a edge function correspondente.
DROP TRIGGER IF EXISTS pipedrive_outbox_capture ON public.pipedrive_deals;
CREATE TRIGGER pipedrive_outbox_capture
  AFTER UPDATE ON public.pipedrive_deals
  FOR EACH ROW EXECUTE FUNCTION public.pipedrive_outbox_capture(
    'deal',
    'title,amount,currency,expected_close_date,stage_id,lost_reason,probability,owner_id,label_ids'
  );

DROP TRIGGER IF EXISTS pipedrive_outbox_capture ON public.pipedrive_persons;
CREATE TRIGGER pipedrive_outbox_capture
  AFTER UPDATE ON public.pipedrive_persons
  FOR EACH ROW EXECUTE FUNCTION public.pipedrive_outbox_capture(
    'person',
    'name,emails,phones,org_pipedrive_id,owner_id,label_ids,marketing_status'
  );

DROP TRIGGER IF EXISTS pipedrive_outbox_capture ON public.pipedrive_organizations;
CREATE TRIGGER pipedrive_outbox_capture
  AFTER UPDATE ON public.pipedrive_organizations
  FOR EACH ROW EXECUTE FUNCTION public.pipedrive_outbox_capture(
    'organization',
    'name,address,owner_id,label_ids'
  );

DROP TRIGGER IF EXISTS pipedrive_outbox_capture ON public.pipedrive_activities;
CREATE TRIGGER pipedrive_outbox_capture
  AFTER UPDATE ON public.pipedrive_activities
  FOR EACH ROW EXECUTE FUNCTION public.pipedrive_outbox_capture(
    'activity',
    'subject,type,due_date,due_time,duration,done,note,location,deal_pipedrive_id,person_pipedrive_id,org_pipedrive_id'
  );

DROP TRIGGER IF EXISTS pipedrive_outbox_capture ON public.pipedrive_notes;
CREATE TRIGGER pipedrive_outbox_capture
  AFTER UPDATE ON public.pipedrive_notes
  FOR EACH ROW EXECUTE FUNCTION public.pipedrive_outbox_capture(
    'note',
    'content,deal_pipedrive_id,person_pipedrive_id,org_pipedrive_id,pinned_to_deal,pinned_to_person,pinned_to_organization'
  );

-- ----------------------------------------------------------------------------
-- 10. CRON: worker da outbox a cada minuto. Sai rapido quando nao ha pendencia
--     (1 SELECT barato), entao rodar o dia todo e ok.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pipedrive-push-outbox-minutely') THEN
    PERFORM cron.unschedule('pipedrive-push-outbox-minutely');
  END IF;
END $$;

SELECT cron.schedule(
  'pipedrive-push-outbox-minutely',
  '* * * * *',
  $job$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/pipedrive-push-outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
      )
    ),
    body := '{}'::jsonb
  );
  $job$
);
