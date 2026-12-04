
CREATE TABLE public.developer_checkin_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.developer_checkin_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers can manage developer checkin tasks"
ON public.developer_checkin_tasks FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(), 'manager')
  OR user_id = auth.uid()
)
WITH CHECK (
  public.has_role(auth.uid(), 'manager')
);

CREATE POLICY "Users can read own checkin tasks"
ON public.developer_checkin_tasks FOR SELECT TO authenticated
USING (user_id = auth.uid());
