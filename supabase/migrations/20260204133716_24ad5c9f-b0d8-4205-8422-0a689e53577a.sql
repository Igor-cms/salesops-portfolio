-- Adicionar coluna created_by
ALTER TABLE public.tasks 
ADD COLUMN created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Preencher created_by com assigned_to para tasks existentes
UPDATE public.tasks SET created_by = assigned_to WHERE created_by IS NULL;

-- Remover políticas antigas
DROP POLICY IF EXISTS "Users can view own tasks" ON public.tasks;
DROP POLICY IF EXISTS "Users can manage own tasks" ON public.tasks;
DROP POLICY IF EXISTS "Managers can view all tasks" ON public.tasks;
DROP POLICY IF EXISTS "Managers can manage all tasks" ON public.tasks;

-- Nova política: Qualquer usuário autenticado pode criar tasks
CREATE POLICY "Authenticated users can create tasks"
ON public.tasks FOR INSERT TO authenticated
WITH CHECK (true);

-- Nova política: Usuários veem tasks criadas por eles OU atribuídas a eles
CREATE POLICY "Users can view relevant tasks"
ON public.tasks FOR SELECT TO authenticated
USING (
  auth.uid() = assigned_to 
  OR auth.uid() = created_by 
  OR public.has_role(auth.uid(), 'manager'::app_role)
);

-- Nova política: Usuários podem gerenciar tasks criadas por eles OU atribuídas a eles
CREATE POLICY "Users can manage relevant tasks"
ON public.tasks FOR UPDATE TO authenticated
USING (
  auth.uid() = assigned_to 
  OR auth.uid() = created_by 
  OR public.has_role(auth.uid(), 'manager'::app_role)
)
WITH CHECK (
  auth.uid() = assigned_to 
  OR auth.uid() = created_by 
  OR public.has_role(auth.uid(), 'manager'::app_role)
);

-- Nova política: Usuários podem deletar tasks criadas por eles
CREATE POLICY "Users can delete own created tasks"
ON public.tasks FOR DELETE TO authenticated
USING (
  auth.uid() = created_by 
  OR public.has_role(auth.uid(), 'manager'::app_role)
);