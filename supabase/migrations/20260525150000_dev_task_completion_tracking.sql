-- Real-time tracking of completed developer tasks.
-- Applied to the live DB via the Management API on 2026-05-25; this file keeps
-- the repo in sync (Lovable does not auto-apply repo migrations).
--
-- checkout_custom_goals_achieved is a TEXT column holding a JSON array of
-- { id, title, status, is_extra, start_time?, end_time?, done_at? }.

-- BEFORE UPDATE: stamp done_at per dev task when it becomes done; preserve the
-- timestamp if it was already done; drop done_at when reverted. Defensive:
-- any error returns NEW unchanged so it never blocks a save.
CREATE OR REPLACE FUNCTION public.stamp_dev_task_done_at()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  old_arr jsonb; new_arr jsonb; elem jsonb; result jsonb := '[]'::jsonb;
  tid text; prev_done_at timestamptz; done_ts timestamptz;
BEGIN
  IF NEW.checkout_custom_goals_achieved IS NULL THEN RETURN NEW; END IF;
  BEGIN new_arr := NEW.checkout_custom_goals_achieved::jsonb; EXCEPTION WHEN OTHERS THEN RETURN NEW; END;
  IF jsonb_typeof(new_arr) <> 'array' THEN RETURN NEW; END IF;
  BEGIN old_arr := COALESCE(OLD.checkout_custom_goals_achieved, '[]')::jsonb; EXCEPTION WHEN OTHERS THEN old_arr := '[]'::jsonb; END;
  IF jsonb_typeof(old_arr) <> 'array' THEN old_arr := '[]'::jsonb; END IF;

  FOR elem IN SELECT * FROM jsonb_array_elements(new_arr) LOOP
    IF elem ? 'status' THEN
      tid := elem->>'id';
      IF elem->>'status' = 'done' THEN
        prev_done_at := NULL;
        SELECT (o->>'done_at')::timestamptz INTO prev_done_at
        FROM jsonb_array_elements(old_arr) o
        WHERE o->>'id' = tid AND o->>'status' = 'done' AND COALESCE(o->>'done_at','') <> ''
        LIMIT 1;
        done_ts := COALESCE(prev_done_at, NULLIF(elem->>'done_at','')::timestamptz, now());
        elem := jsonb_set(elem, '{done_at}', to_jsonb(done_ts));
      ELSE
        elem := elem - 'done_at';
      END IF;
    END IF;
    result := result || elem;
  END LOOP;

  NEW.checkout_custom_goals_achieved := result::text;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$fn$;

-- AFTER UPDATE: notify all owners + developers (except the task owner) for each
-- dev task newly transitioned to done. Bell-only (no modal).
CREATE OR REPLACE FUNCTION public.notify_on_dev_task_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  old_arr jsonb; new_arr jsonb; elem jsonb; tid text; was_done boolean;
  dev_name text; done_label text; rec record;
BEGIN
  IF NEW.checkout_custom_goals_achieved IS NULL THEN RETURN NEW; END IF;
  BEGIN new_arr := NEW.checkout_custom_goals_achieved::jsonb; EXCEPTION WHEN OTHERS THEN RETURN NEW; END;
  IF jsonb_typeof(new_arr) <> 'array' THEN RETURN NEW; END IF;
  BEGIN old_arr := COALESCE(OLD.checkout_custom_goals_achieved, '[]')::jsonb; EXCEPTION WHEN OTHERS THEN old_arr := '[]'::jsonb; END;
  IF jsonb_typeof(old_arr) <> 'array' THEN old_arr := '[]'::jsonb; END IF;

  SELECT COALESCE(full_name, email) INTO dev_name FROM public.profiles WHERE id = NEW.user_id;

  FOR elem IN SELECT * FROM jsonb_array_elements(new_arr) LOOP
    IF elem->>'status' = 'done' THEN
      tid := elem->>'id';
      SELECT EXISTS (
        SELECT 1 FROM jsonb_array_elements(old_arr) o
        WHERE o->>'id' = tid AND o->>'status' = 'done'
      ) INTO was_done;
      IF NOT was_done THEN
        done_label := to_char(COALESCE(NULLIF(elem->>'done_at','')::timestamptz, now()) AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI');
        FOR rec IN
          SELECT DISTINCT ur.user_id FROM public.user_roles ur
          WHERE ur.role IN ('owner','developer') AND ur.user_id <> NEW.user_id
        LOOP
          INSERT INTO public.notifications (user_id, type, title, message, reference_id, reference_type)
          VALUES (
            rec.user_id, 'dev_task_completed', 'Tarefa concluída',
            COALESCE(dev_name,'Developer') || ' concluiu: ' || COALESCE(elem->>'title','tarefa') || ' às ' || done_label,
            NEW.id, 'checkin_log'
          );
        END LOOP;
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_stamp_dev_task_done_at ON public.daily_checkin_logs;
CREATE TRIGGER trg_stamp_dev_task_done_at BEFORE UPDATE ON public.daily_checkin_logs
  FOR EACH ROW EXECUTE FUNCTION public.stamp_dev_task_done_at();

DROP TRIGGER IF EXISTS trg_notify_dev_task_completed ON public.daily_checkin_logs;
CREATE TRIGGER trg_notify_dev_task_completed AFTER UPDATE ON public.daily_checkin_logs
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_dev_task_completed();
