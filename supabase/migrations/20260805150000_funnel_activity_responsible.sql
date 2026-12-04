-- Responsável da atividade do plano de ação deixa de ser texto livre e passa a
-- apontar para uma pessoa de verdade. Com responsável definido, a atividade é
-- espelhada em `tasks` (o gestor de tarefas interno), para a pessoa acompanhar
-- no lugar onde ela já olha as tarefas dela.
--
-- A coluna `responsible` (texto) continua existindo: é o histórico do que já
-- foi escrito à mão. A tela mostra o texto antigo enquanto ninguém escolher
-- uma pessoa.

ALTER TABLE public.funnel_activities
  ADD COLUMN IF NOT EXISTS responsible_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS funnel_activities_responsible_user_id_idx
  ON public.funnel_activities (responsible_user_id);

-- Espelho 1:1 entre a atividade do plano e a tarefa da pessoa. ON DELETE
-- CASCADE: apagou a atividade, a tarefa espelhada some junto (não fica órfã na
-- lista de ninguém).
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS funnel_activity_id uuid
    REFERENCES public.funnel_activities(id) ON DELETE CASCADE;

-- Índice único NÃO parcial de propósito: no Postgres NULLs são distintos entre
-- si, então as tarefas normais (sem atividade de origem) continuam livres, e
-- um índice parcial não serviria de alvo para ON CONFLICT.
CREATE UNIQUE INDEX IF NOT EXISTS tasks_funnel_activity_id_key
  ON public.tasks (funnel_activity_id);
