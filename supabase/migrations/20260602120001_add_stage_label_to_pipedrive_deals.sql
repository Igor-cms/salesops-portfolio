-- Adiciona stage (nome da etapa), label_ids (IDs crus do Pipedrive) e label
-- (nome(s) humano(s)) em pipedrive_deals, e cria pipedrive_deal_labels como
-- dicionario por-cliente de labels (espelha pipedrive_stages).
--
-- Por que: o payload de /v1/recents e /v1/deals so traz stage_id (numero) e
-- label (STRING de IDs separados por virgula, ex "36,43"), nunca o nome da
-- etapa nem o nome do label. Os nomes das etapas vivem em pipedrive_stages; os
-- nomes dos labels vivem em /v1/dealFields (field key='label', options[{id,label}])
-- e nao sao guardados em lugar nenhum hoje. Os IDs de label sao por-conta
-- (ex: "Reactivation"=221 no cliente Northstar, inexistente em outros).
--
-- Para reproduzir localmente filtros do Pipedrive que dependem de pipeline /
-- etapa / label (ex: pipeline "New clients", excluir etapa "Base", excluir
-- label "Reactivation") precisamos do nome resolvido por cliente. Mantemos
-- stage_id existente e adicionamos os nomes desnormalizados para leitura rapida
-- no frontend, alem do dicionario para re-resolucao sem re-sync.
--
-- As Edge Functions que sincronizam deals serao atualizadas em paralelo para
-- popular stage/label/label_ids. A chave canonica continua sendo stage_id /
-- label_ids; as colunas de nome sao snapshots de conveniencia.

ALTER TABLE public.pipedrive_deals
  ADD COLUMN IF NOT EXISTS stage TEXT,
  ADD COLUMN IF NOT EXISTS label_ids TEXT,
  ADD COLUMN IF NOT EXISTS label TEXT;

-- Index para filtros locais por etapa (ex: excluir "Base").
CREATE INDEX IF NOT EXISTS idx_pipedrive_deals_client_stage
  ON public.pipedrive_deals (client_id, stage);

-- Dicionario por-cliente de labels do Pipedrive (id da option -> nome).
-- Espelha pipedrive_stages: mesma estrutura de RLS e trigger.
CREATE TABLE IF NOT EXISTS public.pipedrive_deal_labels (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  pipedrive_id TEXT NOT NULL,   -- option id do label, ex "221"
  name TEXT NOT NULL,           -- nome humano, ex "Reactivation"
  color TEXT,
  active_flag BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, pipedrive_id)
);

ALTER TABLE public.pipedrive_deal_labels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can manage deal labels"
  ON public.pipedrive_deal_labels FOR ALL
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Users can view deal labels for assigned clients"
  ON public.pipedrive_deal_labels FOR SELECT
  USING (has_client_access(auth.uid(), client_id));

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.pipedrive_deal_labels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
