
-- Create task_statuses table for customizable statuses
CREATE TABLE public.task_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#6b7280',
  position INTEGER DEFAULT 0,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Insert default statuses (global, client_id = NULL)
INSERT INTO public.task_statuses (client_id, name, color, position, is_default) VALUES
(NULL, 'To Do', '#6b7280', 0, true),
(NULL, 'In Progress', '#3b82f6', 1, false),
(NULL, 'Review', '#f59e0b', 2, false),
(NULL, 'Done', '#22c55e', 3, false);

-- Create task_subtasks table
CREATE TABLE public.task_subtasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  completed BOOLEAN DEFAULT false,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create task_tags table
CREATE TABLE public.task_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#6b7280',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create task_tag_assignments junction table
CREATE TABLE public.task_tag_assignments (
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  tag_id UUID REFERENCES public.task_tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (task_id, tag_id)
);

-- Create task_comments table
CREATE TABLE public.task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  user_id UUID NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Add position column to tasks for manual ordering
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS position INTEGER DEFAULT 0;

-- Add status_id column to tasks (keeping old status for migration)
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS status_id UUID REFERENCES public.task_statuses(id);

-- Enable RLS on all new tables
ALTER TABLE public.task_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_tag_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

-- RLS policies for task_statuses
CREATE POLICY "Users can view all statuses" ON public.task_statuses
  FOR SELECT USING (client_id IS NULL OR has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage statuses" ON public.task_statuses
  FOR ALL USING (has_role(auth.uid(), 'manager'::app_role));

-- RLS policies for task_subtasks
CREATE POLICY "Users can view subtasks of own tasks" ON public.task_subtasks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.assigned_to = auth.uid())
    OR has_role(auth.uid(), 'manager'::app_role)
  );

CREATE POLICY "Users can manage subtasks of own tasks" ON public.task_subtasks
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.assigned_to = auth.uid())
    OR has_role(auth.uid(), 'manager'::app_role)
  );

-- RLS policies for task_tags
CREATE POLICY "Users can view tags" ON public.task_tags
  FOR SELECT USING (client_id IS NULL OR has_client_access(auth.uid(), client_id));

CREATE POLICY "Managers can manage tags" ON public.task_tags
  FOR ALL USING (has_role(auth.uid(), 'manager'::app_role));

-- RLS policies for task_tag_assignments
CREATE POLICY "Users can view tag assignments" ON public.task_tag_assignments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (t.assigned_to = auth.uid() OR has_role(auth.uid(), 'manager'::app_role)))
  );

CREATE POLICY "Users can manage tag assignments on own tasks" ON public.task_tag_assignments
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.assigned_to = auth.uid())
    OR has_role(auth.uid(), 'manager'::app_role)
  );

-- RLS policies for task_comments
CREATE POLICY "Users can view comments on accessible tasks" ON public.task_comments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (t.assigned_to = auth.uid() OR has_role(auth.uid(), 'manager'::app_role)))
  );

CREATE POLICY "Users can create comments" ON public.task_comments
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own comments" ON public.task_comments
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own comments" ON public.task_comments
  FOR DELETE USING (auth.uid() = user_id OR has_role(auth.uid(), 'manager'::app_role));
