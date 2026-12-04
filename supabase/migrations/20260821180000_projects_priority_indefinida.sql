-- Prioridade "indefinida" nos projetos.
--
-- Nem toda iniciativa entra no radar já priorizada: a página existe justamente
-- para guardar o que ainda não foi decidido. Forçar alta/média/baixa na
-- criação produzia prioridade fake, que é pior que prioridade ausente.
--
-- Vira o novo padrão pelo mesmo motivo: quem cria escolhe quando souber.
-- Na ordenação por prioridade ela fica por último, depois de "baixa".

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_priority_check;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_priority_check
  CHECK (priority IN ('alta', 'media', 'baixa', 'indefinida'));

ALTER TABLE public.projects
  ALTER COLUMN priority SET DEFAULT 'indefinida';
