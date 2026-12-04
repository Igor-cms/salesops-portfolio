-- Tipos de atividade REAIS de cada conta, para o filtro do Copiloto.
--
-- A lista de tipos era fixa no código e não tinha "instagram" — que é o
-- segundo tipo mais comum do CRM (711 abertas na Northstar, 939 na Cedar).
-- Também faltavam no_show_meeting, unanswered_call e os tipos de automação
-- que cada conta cria por conta própria (fup_insta_automacao, group_email_...),
-- além de variações com erro de digitação no próprio Pipedrive ("whastapp").
-- Em vez de perseguir essa lista à mão, o filtro passa a perguntar ao banco.
--
-- SECURITY INVOKER (padrão): a RLS de pipedrive_activities continua valendo
-- para quem chama.
CREATE OR REPLACE FUNCTION public.copilot_activity_types(p_client_id uuid)
RETURNS TABLE (type text, open_count bigint)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT a.type, count(*) AS open_count
  FROM public.pipedrive_activities a
  WHERE a.client_id = p_client_id
    AND a.done = false
    AND coalesce(a.active_flag, true)
    AND nullif(trim(coalesce(a.type, '')), '') IS NOT NULL
  GROUP BY a.type
  ORDER BY count(*) DESC;
$$;

GRANT EXECUTE ON FUNCTION public.copilot_activity_types(uuid) TO authenticated;
