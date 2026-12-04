-- Adicionar referência de goal_task na tabela tasks
ALTER TABLE public.tasks 
ADD COLUMN goal_task_id uuid REFERENCES public.user_goal_tasks(id) ON DELETE SET NULL;

-- Índice único para evitar duplicatas
CREATE UNIQUE INDEX tasks_goal_task_id_unique 
ON public.tasks(goal_task_id) 
WHERE goal_task_id IS NOT NULL;

-- Comentário para documentação
COMMENT ON COLUMN public.tasks.goal_task_id IS 'Referência à tarefa de apoio de metas que gerou esta task';