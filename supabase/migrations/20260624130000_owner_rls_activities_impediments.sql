-- Mesmo problema do check-in: políticas só liberavam a role 'manager', mas no app
-- owner/developer também gerenciam. Owners viam a UI mas o INSERT/UPDATE caía em
-- 0 linhas silenciosamente (ex.: "atividades do funil não salvaram").

-- 1) funnel_activities: owner/developer também gerenciam (plano de ação por funil).
DROP POLICY IF EXISTS "Managers can manage funnel_activities" ON public.funnel_activities;
CREATE POLICY "Managers can manage funnel_activities"
  ON public.funnel_activities FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  );

-- 2) impediments: o owner (ex.: demo-owner) enxerga e resolve TODOS os impedimentos,
-- de qualquer conta — pra acompanhar o time inteiro com o dono de cada um.
DROP POLICY IF EXISTS "Owners manage all impediments" ON public.impediments;
CREATE POLICY "Owners manage all impediments"
  ON public.impediments FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));
