-- Copiloto: com que nome a conta assina as mensagens.
--
-- Correção de premissa. A primeira versão desta correção assumiu que a
-- mensagem deve ser assinada por quem está operando a ferramenta. É o
-- contrário: a assinatura é uma propriedade da CONTA.
--
-- Na Northstar a Casey é a vendedora que opera, e as mensagens têm que sair
-- assinadas como Alex, que é a gestora. No Harbor a Riley opera e a
-- assinatura de e-mail dela já dizia "Alex" — o time vinha resolvendo isso na
-- mão, uma pessoa por vez, em copilot_email_signatures.
--
-- Este campo generaliza: vale para todos os canais e para qualquer pessoa que
-- opere a conta. NULL = a conta não definiu nome; nesse caso o Copiloto NÃO
-- assina e não inventa nome (melhor não assinar do que assinar errado).

ALTER TABLE public.client_brand_voice
  ADD COLUMN IF NOT EXISTS sender_name text;

COMMENT ON COLUMN public.client_brand_voice.sender_name IS
  'Nome com que as mensagens desta conta são assinadas, independente de quem está operando o Copiloto. NULL = não assinar.';

-- Northstar: informado pelo time em 2026-08-21 (Casey opera, Alex assina).
UPDATE public.client_brand_voice
   SET sender_name = 'Alex', updated_at = now()
 WHERE client_id = (SELECT id FROM public.clients WHERE name = 'Northstar')
   AND sender_name IS NULL;
