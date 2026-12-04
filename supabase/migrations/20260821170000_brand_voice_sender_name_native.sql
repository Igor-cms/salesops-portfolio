-- Copiloto: "Assinar como" da Cedar.
--
-- Ficou NULL na 20260821160000 porque o time ainda não tinha confirmado.
-- Confirmado em 2026-08-21: Ana. Fecha as quatro contas que usam o Copiloto.
--
-- Daqui para frente isto se edita em Canvas > Brand voice ("Assinar como"),
-- sem migration.

UPDATE public.client_brand_voice bv
   SET sender_name = 'Ana', updated_at = now()
  FROM public.clients c
 WHERE c.id = bv.client_id
   AND c.name = 'Cedar'
   AND bv.sender_name IS DISTINCT FROM 'Ana';

DO $mig$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.name, coalesce(bv.sender_name, '(NULL - nao assina)') AS assina
      FROM public.clients c
      JOIN public.client_brand_voice bv ON bv.client_id = c.id
     WHERE c.name IN ('Northstar', 'Father''s', 'Harbor', 'Cedar')
     ORDER BY c.name
  LOOP
    RAISE NOTICE 'Assinar como -> %: %', r.name, r.assina;
  END LOOP;
END $mig$;
