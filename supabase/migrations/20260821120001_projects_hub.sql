-- Página "Projetos" (menu Gestão): o radar de iniciativas internas da SalesOps.
--
-- O problema que ela resolve: melhorias importantes que ainda não começaram
-- somem de vista até virarem urgência. Aqui cada uma vira um PROJETO: esforço
-- com tempo determinado para alcançar um objetivo, com dono, envolvidos,
-- prazo e progresso.
--
-- Três tabelas:
--   projects          o projeto em si (status, prioridade, prazos, área…)
--   project_members   quem participa e quanto tempo aloca (h/dia ou h/semana)
--   project_tasks     atividades em árvore (parent_id), até 3 níveis na UI,
--                     com checklist (done) e ordenação manual (position)
--
-- Acesso: por ora a página é do time de developer (decisão do produto: é
-- quem vai estrear e calibrar o fluxo). O RLS espelha isso: developer faz
-- tudo, o resto não vê nada. Abrir para manager depois é trocar as policies.

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  owner_user_id uuid REFERENCES public.profiles(id),
  status text NOT NULL DEFAULT 'futuro'
    CHECK (status IN ('futuro', 'ativo', 'pausado', 'concluido')),
  priority text NOT NULL DEFAULT 'media'
    CHECK (priority IN ('alta', 'media', 'baixa')),
  area text,
  start_date date,
  due_date date,
  -- Duração estimada em dias úteis de esforço; informativa, não trava nada.
  estimated_days numeric,
  notes text,
  next_steps text,
  position integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  -- Alocação POR PESSOA: um projeto envolve cargas diferentes. `hours` na
  -- cadência escolhida (2h/dia ≠ 2h/semana).
  hours numeric NOT NULL DEFAULT 0,
  cadence text NOT NULL DEFAULT 'semanal' CHECK (cadence IN ('diaria', 'semanal')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.project_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  -- Árvore: atividade → sub → sub-sub. O limite de 3 níveis fica na UI;
  -- o banco só garante que apagar o pai leva os filhos junto.
  parent_id uuid REFERENCES public.project_tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS project_members_project_idx ON public.project_members (project_id);
CREATE INDEX IF NOT EXISTS project_tasks_project_idx ON public.project_tasks (project_id);
CREATE INDEX IF NOT EXISTS project_tasks_parent_idx ON public.project_tasks (parent_id);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Developers manage projects" ON public.projects;
CREATE POLICY "Developers manage projects" ON public.projects
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'developer'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'developer'::app_role));

DROP POLICY IF EXISTS "Developers manage project members" ON public.project_members;
CREATE POLICY "Developers manage project members" ON public.project_members
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'developer'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'developer'::app_role));

DROP POLICY IF EXISTS "Developers manage project tasks" ON public.project_tasks;
CREATE POLICY "Developers manage project tasks" ON public.project_tasks
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'developer'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'developer'::app_role));
