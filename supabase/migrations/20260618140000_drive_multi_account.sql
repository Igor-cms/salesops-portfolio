-- Fase 2 (correção de modelo): uma reunião pode pertencer a VÁRIAS contas.
--
-- Todas as reuniões caem em um Drive só (o do dono da conta conectada). Qual
-- conta cada reunião pertence sai do TÍTULO (ex.: "Estratégia das Contas
-- (Northstar + Cedar + Harbor)" → 3 contas). A mesma nota é replicada por conta.
-- Logo, a idempotência passa a ser por (arquivo do Drive + cliente), não só
-- por arquivo.

DROP INDEX IF EXISTS uq_meeting_notes_drive_file_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meeting_notes_drive_file_client
  ON public.meeting_notes(drive_file_id, client_id)
  WHERE drive_file_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
