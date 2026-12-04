-- Copiloto: "Assinar como" das contas restantes.
--
-- Confirmado pelo time em 2026-08-21: quem opera não é quem assina.
--   Northstar -> Alex  (já definido em 20260821150000)
--   Summit  -> Taylor
--   Harbor     -> Alex    (batia com a assinatura de e-mail que a Riley já
--                         tinha cadastrado na mão para essa conta)
--   Cedar    -> ainda sem confirmação; fica NULL de propósito. Com NULL o
--                Copiloto não assina e não inventa nome, que é o
--                comportamento seguro até alguém confirmar.
--
-- O campo é editável em Canvas > Brand voice ("Assinar como"), então daqui
-- para frente não precisa de migration para mudar.

UPDATE public.client_brand_voice bv
   SET sender_name = v.nome, updated_at = now()
  FROM (VALUES
    ('Father''s', 'Taylor'),
    ('Harbor', 'Alex')
  ) AS v(conta, nome)
  JOIN public.clients c ON c.name = v.conta
 WHERE bv.client_id = c.id
   AND bv.sender_name IS DISTINCT FROM v.nome;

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
