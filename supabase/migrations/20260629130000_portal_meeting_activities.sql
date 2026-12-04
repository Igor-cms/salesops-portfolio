-- Painel da Conta — resumo agregado de atividades de reunião para o gráfico
-- "Meetings (Done vs To do)". pipedrive_activities é NEGADA ao cliente externo
-- (hardening); esta função SECURITY DEFINER devolve só CONTAGENS agregadas
-- (sem linhas/assuntos/notas), checando has_client_access do chamador.
CREATE OR REPLACE FUNCTION public.portal_meeting_activities(_client_id uuid)
RETURNS TABLE (done boolean, type text, n bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.done, a.type, count(*)::bigint
  FROM public.pipedrive_activities a
  WHERE a.client_id = _client_id
    AND public.has_client_access(auth.uid(), _client_id)
    AND a.type IN ('call', 'meeting', 'no_show_meeting')
    AND a.due_date >= date_trunc('year', now())::date
  GROUP BY a.done, a.type
$$;

GRANT EXECUTE ON FUNCTION public.portal_meeting_activities(uuid) TO authenticated;
