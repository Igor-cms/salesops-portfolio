-- Marcação manual do funil de uma reunião (ex.: 'cs', 'reactivation'). null =
-- reunião de aquisição padrão (New Client). Combina com a fonte Pipedrive
-- (atividades meeting com deal no funil), deduplicando por pipedrive_activity_id.
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS funnel_tag text;
