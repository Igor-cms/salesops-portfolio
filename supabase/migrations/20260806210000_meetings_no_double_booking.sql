-- Impede a MESMA reunião ser criada duas vezes (clique duplo em "Confirmar
-- Agendamento").
--
-- O caso que motivou isto: duas linhas criadas com 143ms de diferença, cada
-- uma com seu evento no Google Calendar e sua atividade no Pipedrive. O
-- convidado recebeu dois convites, com dois links de Meet diferentes.
--
-- Conferir "já existe?" com SELECT antes do INSERT não fecha isso: as duas
-- requisições chegam praticamente juntas e nenhuma enxerga a outra. Só uma
-- restrição no banco serializa de verdade.
--
-- Duas reuniões com o mesmo convidado, no mesmo horário, com o mesmo vendedor
-- e na mesma conta não existem no mundo real — a pessoa não está em dois
-- lugares ao mesmo tempo. Remarcar não conflita: a remarcação muda o horário.
--
-- O índice é PARCIAL por data porque a base já tem 5 pares duplicados
-- históricos (de 43s a 23h de intervalo — esses são humanos, não clique
-- duplo). Um índice total falharia na criação, e apagar dado antigo não é
-- decisão desta migration.
CREATE UNIQUE INDEX IF NOT EXISTS meetings_no_double_booking
  ON public.meetings (client_id, guest_email, scheduled_at, performer_user_id)
  WHERE created_at > '2026-08-06 00:00:00+00';
