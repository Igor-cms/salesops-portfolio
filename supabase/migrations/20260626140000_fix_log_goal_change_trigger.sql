-- BUG: o trigger log_goal_change (AFTER UPDATE em daily_checkin_goals) registra
-- mudanças de meta em goal_change_log. daily_target é TEXT e era inserido direto
-- nas colunas NUMERIC old_value/new_value; qualquer falha do INSERT do log (cast,
-- RLS, etc.) propagava e fazia ROLLBACK do próprio UPDATE da meta. Resultado:
-- NENHUMA edição de meta no check-in persistia (goal_change_log ficou vazio) e o
-- gestor via "dificuldade ao salvar".
--
-- Correção: o logging vira best-effort — cast seguro (texto não-numérico vira
-- NULL) e EXCEPTION WHEN OTHERS engole qualquer erro, garantindo que o save da
-- meta NUNCA é derrubado pelo log.
CREATE OR REPLACE FUNCTION public.log_goal_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  num_re CONSTANT text := '^\s*-?\d+(\.\d+)?\s*$';
BEGIN
  BEGIN
    IF NEW.daily_target IS DISTINCT FROM OLD.daily_target THEN
      INSERT INTO public.goal_change_log (goal_id, client_id, user_id, field, old_value, new_value, changed_by)
      VALUES (
        NEW.id, NEW.client_id, NEW.user_id, 'daily_target',
        CASE WHEN OLD.daily_target ~ num_re THEN trim(OLD.daily_target)::numeric ELSE NULL END,
        CASE WHEN NEW.daily_target ~ num_re THEN trim(NEW.daily_target)::numeric ELSE NULL END,
        auth.uid()
      );
    END IF;
    IF NEW.monthly_target IS DISTINCT FROM OLD.monthly_target THEN
      INSERT INTO public.goal_change_log (goal_id, client_id, user_id, field, old_value, new_value, changed_by)
      VALUES (NEW.id, NEW.client_id, NEW.user_id, 'monthly_target', OLD.monthly_target, NEW.monthly_target, auth.uid());
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- O log de auditoria é secundário; nunca pode impedir o save da meta.
    NULL;
  END;
  RETURN NEW;
END;
$function$;
