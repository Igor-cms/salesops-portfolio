-- Repositório de reuniões + motor de resumo/atividades (Fase 1).
--
-- Uma "nota de reunião" (meeting_notes) guarda o texto bruto de uma reunião —
-- transcrição do Google Meet (Fase 2) OU um texto colado manualmente (telefone,
-- conversa avulsa). A IA gera um resumo estruturado e propõe atividades
-- (meeting_action_items). A pessoa aprova/rejeita cada atividade; ao aprovar,
-- ela vira uma task de verdade (tasks.created_task_id).
--
-- Agrupamento por Cliente SalesOps (client_id), como combinado.

-- Origem da nota
CREATE TYPE public.meeting_note_source AS ENUM ('google_meet', 'manual_note', 'phone_call');

CREATE TABLE public.meeting_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  -- Vínculo opcional com uma reunião já registrada (preenchido na Fase 2 / Drive)
  meeting_id UUID REFERENCES public.meetings(id) ON DELETE SET NULL,
  source public.meeting_note_source NOT NULL DEFAULT 'manual_note',
  title TEXT,
  guest_company TEXT,
  raw_text TEXT NOT NULL,
  summary TEXT,
  -- Referências da Fase 2 (Drive/Meet); ficam nulas na Fase 1
  drive_file_id TEXT,
  recording_url TEXT,
  occurred_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'summarized', 'reviewed')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE public.meeting_action_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id UUID REFERENCES public.meeting_notes(id) ON DELETE CASCADE NOT NULL,
  -- client_id desnormalizado para RLS e agrupamento por empresa cliente
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  suggested_assignee UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  suggested_due_date DATE,
  suggested_priority TEXT NOT NULL DEFAULT 'medium' CHECK (suggested_priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  -- Task criada quando a atividade é aprovada
  created_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_meeting_notes_client_id ON public.meeting_notes(client_id);
CREATE INDEX idx_meeting_notes_status ON public.meeting_notes(status);
CREATE INDEX idx_meeting_action_items_note_id ON public.meeting_action_items(note_id);
CREATE INDEX idx_meeting_action_items_client_id ON public.meeting_action_items(client_id);
CREATE INDEX idx_meeting_action_items_status ON public.meeting_action_items(status);

ALTER TABLE public.meeting_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_action_items ENABLE ROW LEVEL SECURITY;

-- Acesso por cliente: quem tem acesso ao cliente (e managers) vê e gerencia.
-- has_client_access já retorna true para managers.
CREATE POLICY "Users can view meeting notes for assigned clients"
  ON public.meeting_notes FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Users can manage meeting notes for assigned clients"
  ON public.meeting_notes FOR ALL USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Users can view action items for assigned clients"
  ON public.meeting_action_items FOR SELECT USING (public.has_client_access(auth.uid(), client_id));
CREATE POLICY "Users can manage action items for assigned clients"
  ON public.meeting_action_items FOR ALL USING (public.has_client_access(auth.uid(), client_id));

CREATE TRIGGER update_meeting_notes_updated_at BEFORE UPDATE ON public.meeting_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_meeting_action_items_updated_at BEFORE UPDATE ON public.meeting_action_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
