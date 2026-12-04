-- De qual calendário sai o convite da reunião marcada pela plataforma.
--
-- Por padrão (false) o convite nasce no calendário DA CONTA: o prospect de uma
-- roastery vê o e-mail da roastery, não o de alguém da SalesOps. Esse é o núcleo
-- do modelo de agência e não deve mudar para as contas de cliente.
--
-- Com true, o convite nasce no calendário de QUEM VAI FAZER a reunião. Serve
-- para a conta da própria SalesOps, onde não há roastery a representar: quem
-- convida é a pessoa, e o convidado vê o nome dela. Nesse caso o evento interno
-- separado deixa de existir — a reunião já está no calendário dela, porque ela
-- é a organizadora.
--
-- É coluna e não nome fixo no código para o time poder ligar isso em outra
-- conta sem depender de deploy.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS invite_from_performer boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.clients.invite_from_performer IS
  'true = convite do convidado nasce no calendário do performer (conta própria); false = no calendário da conta (o prospect vê o e-mail da roastery).';

-- A conta da própria SalesOps é o caso que motivou isso.
UPDATE public.clients SET invite_from_performer = true WHERE name = 'SalesOps';
