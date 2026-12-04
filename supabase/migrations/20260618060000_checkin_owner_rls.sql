-- BUG: a policy "Owner or manager …" de daily_checkin_goals e daily_checkin_logs
-- só permitia escrita para o dono (user_id = auth.uid()) ou para a role
-- 'manager' — apesar do nome, NÃO incluía a role 'owner'. No app, quem gerencia
-- check-ins é o owner (canManageCheckins = isOwner) e owner é tratado como
-- gestor (isManager = manager || owner || developer). Como há owners que NÃO têm
-- a role 'manager', as edições deles (ex.: corrigir o FUP de um SDR) caíam em
-- "0 linhas afetadas" silenciosamente (RLS não bloqueia com erro, apenas filtra
-- as linhas), então a meta/realizado nunca era atualizada e voltava a aparecer
-- o valor antigo. Inclui 'owner' (e 'developer', para alinhar com o isManager do
-- app) no USING e no WITH CHECK das duas tabelas.

DROP POLICY IF EXISTS "Owner or manager daily_checkin_goals" ON public.daily_checkin_goals;
CREATE POLICY "Owner or manager daily_checkin_goals"
  ON public.daily_checkin_goals FOR ALL
  USING (
    user_id = auth.uid()
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  )
  WITH CHECK (
    user_id = auth.uid()
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  );

DROP POLICY IF EXISTS "Owner or manager daily_checkin_logs" ON public.daily_checkin_logs;
CREATE POLICY "Owner or manager daily_checkin_logs"
  ON public.daily_checkin_logs FOR ALL
  USING (
    user_id = auth.uid()
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  )
  WITH CHECK (
    user_id = auth.uid()
    OR has_role(auth.uid(), 'manager'::app_role)
    OR has_role(auth.uid(), 'owner'::app_role)
    OR has_role(auth.uid(), 'developer'::app_role)
  );
