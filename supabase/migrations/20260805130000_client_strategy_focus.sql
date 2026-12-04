-- Bloco "Focus" do Account Portal: o gargalo identificado na conta, com
-- esperado x realizado, e as opções em discussão para resolvê-lo. Fica no topo
-- da página (logo abaixo do cabeçalho) porque é a leitura que enquadra todo o
-- resto do painel.
--
-- Uma linha por cliente. metrics = [{label, expected, actual}];
-- body = texto em markdown-lite (## título, - item, dois espaços = subitem).

CREATE TABLE IF NOT EXISTS public.client_strategy_focus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL UNIQUE REFERENCES public.clients(id) ON DELETE CASCADE,
  headline text,
  summary text,
  metrics jsonb NOT NULL DEFAULT '[]'::jsonb,
  body text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_strategy_focus ENABLE ROW LEVEL SECURITY;

-- Leitura: quem tem acesso ao cliente (inclui o cliente externo).
DROP POLICY IF EXISTS "strategy_focus_select_by_client_access" ON public.client_strategy_focus;
CREATE POLICY "strategy_focus_select_by_client_access"
  ON public.client_strategy_focus FOR SELECT
  USING (public.has_client_access(auth.uid(), client_id));

-- Escrita: apenas managers (owner/developer herdam via has_role).
DROP POLICY IF EXISTS "strategy_focus_manage_by_managers" ON public.client_strategy_focus;
CREATE POLICY "strategy_focus_manage_by_managers"
  ON public.client_strategy_focus FOR ALL
  USING (public.has_role(auth.uid(), 'manager'))
  WITH CHECK (public.has_role(auth.uid(), 'manager'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_strategy_focus TO authenticated;
GRANT ALL ON public.client_strategy_focus TO service_role;

-- Conteúdo inicial do Summit (agosto/2026). Editável na própria tela; os
-- números de esperado x realizado vieram da análise do funil.
INSERT INTO public.client_strategy_focus (client_id, headline, summary, metrics, body)
SELECT
  c.id,
  'Focus: conversion and average order value',
  'The bottleneck is the lead time on the last stage of the funnel and the average order value. Both are below what we would expect, and they compound: slower decisions lead to smaller first orders.',
  '[{"label":"Funnel conversion","expected":"42%","actual":"17%"},{"label":"Average order value","expected":"EUR 380","actual":"EUR 291"}]'::jsonb,
  '## How do we increase conversion?
Lead time — the buyer needs a reason to buy now.
- Option 1: the account is deactivated if there is no first purchase within 7 days.
- Option 2: the discount only holds while [to be defined]

## How do we increase the average order value?
- Raise the MOQ: 3.0 kg -> 5 kg? -> EUR 150 minimum.
- Free shipping: 10 kg -> EUR 300 minimum.

### Option 1
- Raise prices by 10% (this is the listed price anyway). Those 10% become room to negotiate, so buyers stay longer and order the way we want.
  - 10% off for orders above EUR 500 placed within the first 7 days after the call.
  - If they say they cannot, we offer to create their account later so they keep access to the special price.

### Option 2
- Discounted coffee bundles for the first purchase:
  - EUR 350 — free shipping
  - EUR 500 — free shipping + 5% off
  - EUR 700 — free shipping + 10% off, or 5% off + 5% cashback

The next challenge after this one is repurchase.'
FROM public.clients c
WHERE c.name ILIKE 'father%'
ON CONFLICT (client_id) DO NOTHING;
