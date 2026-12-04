-- Match da captura de conversa com o deal certo, numa consulta só.
--
-- A edge function fazia uma sequência de consultas que (a) ignorava o handle do
-- Instagram — o sinal mais forte que a operação tem, com 16.751 organizações
-- guardando o link no raw do Pipedrive —, (b) só olhava primary_email,
-- ignorando e-mails secundários e o person_email do próprio deal, (c) só
-- achava deal pela pessoa, nunca pela organização, e (d) comparava nome com
-- acento ("Cafe Soelle" não casava com "Café Soelle").
--
-- Agora cada sinal pontua e a soma decide. O chamador casa direto quando o
-- primeiro colocado é forte e está claramente na frente; caso contrário manda
-- o melhor palpite como sugestão de confirmação.
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION public.copilot_match_capture(
  p_client_id uuid,
  p_emails text[] DEFAULT '{}',
  p_phones text[] DEFAULT '{}',
  p_handle text DEFAULT NULL,
  p_contact_name text DEFAULT NULL,
  p_company_name text DEFAULT NULL
)
RETURNS TABLE (
  deal_pipedrive_id text,
  deal_title text,
  person_pipedrive_id text,
  person_name text,
  org_pipedrive_id text,
  org_name text,
  score int,
  signals text[]
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
WITH params AS (
  SELECT
    nullif(regexp_replace(
      regexp_replace(coalesce(p_handle, ''), '^.*instagram\.com/', '', 'i'),
      '[^A-Za-z0-9_.]', '', 'g'), '') AS handle,
    nullif(trim(coalesce(p_contact_name, '')), '') AS contact_name,
    nullif(trim(coalesce(p_company_name, '')), '') AS company_name
),
emails_lc AS (SELECT lower(trim(e)) AS e FROM unnest(coalesce(p_emails, '{}')) e WHERE trim(e) <> ''),
phones_d AS (
  SELECT right(regexp_replace(ph, '\D', '', 'g'), 8) AS d
  FROM unnest(coalesce(p_phones, '{}')) ph
  WHERE length(regexp_replace(ph, '\D', '', 'g')) >= 8
),
per_email AS (
  SELECT p.pipedrive_id, p.name, p.org_pipedrive_id, 100 AS score, 'e-mail' AS signal
  FROM pipedrive_persons p
  WHERE p.client_id = p_client_id AND EXISTS (SELECT 1 FROM emails_lc)
    AND (
      lower(p.primary_email) IN (SELECT e FROM emails_lc)
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(coalesce(p.emails, '[]'::jsonb)) je
        WHERE lower(je->>'value') IN (SELECT e FROM emails_lc)
      )
    )
),
per_phone AS (
  SELECT p.pipedrive_id, p.name, p.org_pipedrive_id, 70 AS score, 'telefone' AS signal
  FROM pipedrive_persons p
  WHERE p.client_id = p_client_id
    AND EXISTS (SELECT 1 FROM phones_d d WHERE p.primary_phone LIKE '%' || d.d || '%')
),
per_name AS (
  SELECT p.pipedrive_id, p.name, p.org_pipedrive_id, 40 AS score, 'nome' AS signal
  FROM pipedrive_persons p, params
  WHERE p.client_id = p_client_id AND params.contact_name IS NOT NULL
    AND unaccent(lower(p.name)) LIKE '%' || unaccent(lower(params.contact_name)) || '%'
  LIMIT 25
),
persons AS (
  SELECT * FROM per_email UNION ALL SELECT * FROM per_phone UNION ALL SELECT * FROM per_name
),
org_handle AS (
  SELECT o.pipedrive_id, o.name, 80 AS score, 'instagram' AS signal
  FROM pipedrive_organizations o, params
  WHERE o.client_id = p_client_id AND params.handle IS NOT NULL
    AND o.raw::text ~* ('instagram\.com/' || params.handle || '([^A-Za-z0-9_.]|$)')
  LIMIT 10
),
org_name AS (
  SELECT o.pipedrive_id, o.name, 50 AS score, 'empresa' AS signal
  FROM pipedrive_organizations o, params
  WHERE o.client_id = p_client_id AND params.company_name IS NOT NULL
    AND unaccent(lower(o.name)) LIKE '%' || unaccent(lower(params.company_name)) || '%'
  LIMIT 15
),
orgs AS (SELECT * FROM org_handle UNION ALL SELECT * FROM org_name),
hits AS (
  SELECT d.pipedrive_id AS deal_id, d.title, d.person_pipedrive_id, s.name AS person_name,
         d.org_pipedrive_id, s.score, s.signal
  FROM persons s
  JOIN pipedrive_deals d
    ON d.client_id = p_client_id AND d.status = 'open' AND d.person_pipedrive_id = s.pipedrive_id
  UNION ALL
  SELECT d.pipedrive_id, d.title, d.person_pipedrive_id, NULL, d.org_pipedrive_id, o.score, o.signal
  FROM orgs o
  JOIN pipedrive_deals d
    ON d.client_id = p_client_id AND d.status = 'open' AND d.org_pipedrive_id = o.pipedrive_id
  UNION ALL
  SELECT d.pipedrive_id, d.title, d.person_pipedrive_id, NULL, d.org_pipedrive_id, 90, 'e-mail no deal'
  FROM pipedrive_deals d
  WHERE d.client_id = p_client_id AND d.status = 'open'
    AND lower(d.person_email) IN (SELECT e FROM emails_lc)
)
SELECT
  h.deal_id, max(h.title), max(h.person_pipedrive_id), max(h.person_name),
  max(h.org_pipedrive_id), max(og.name),
  sum(DISTINCT h.score)::int, array_agg(DISTINCT h.signal)
FROM hits h
LEFT JOIN pipedrive_organizations og
  ON og.client_id = p_client_id AND og.pipedrive_id = h.org_pipedrive_id
GROUP BY h.deal_id
ORDER BY 7 DESC
LIMIT 8;
$$;

GRANT EXECUTE ON FUNCTION public.copilot_match_capture(uuid, text[], text[], text, text, text) TO authenticated, service_role;
