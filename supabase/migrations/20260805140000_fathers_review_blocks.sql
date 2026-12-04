-- Blocos de revisão mensal no Account Portal, inspirados no documento
-- "Sales Performance Review" do Summit: receita x meta, o que funcionou /
-- o que não funcionou, pedidos um a um e o plano do mês seguinte.
--
-- Todos nascem DESLIGADOS no registry (defaultVisible: false). Só aparecem em
-- quem tiver linha em client_portal_sections com visible = true — aqui, só o
-- Summit. Nenhuma outra conta muda.

ALTER TABLE public.client_strategy_focus
  ADD COLUMN IF NOT EXISTS revenue_target numeric,
  ADD COLUMN IF NOT EXISTS target_aov numeric,
  ADD COLUMN IF NOT EXISTS period_label text,
  ADD COLUMN IF NOT EXISTS wins text,
  ADD COLUMN IF NOT EXISTS gaps text,
  ADD COLUMN IF NOT EXISTS plan text;

-- Conteúdo do Summit (revisão do mês 1: 12/jun a 31/jul de 2026).
UPDATE public.client_strategy_focus f
SET
  revenue_target = 5000,
  target_aov = 450,
  period_label = 'July 2026',
  wins = 'Reach was never the constraint. | 1,172 accounts contacted in seven weeks, 1,840 logged activities. The machine runs.
A 23% reply rate is strong for cold wholesale outreach. | 270 roasteries and cafes engaged from a standing start.
Closing accelerated through the month. | 1 order in the first 12 days of July, 6 from 13 July onward. Weekly revenue went EUR 150 to EUR 574 to EUR 821.
Nothing is being thrown away. | 25 accounts that could not close were routed into the sample and expected-purchase tracks instead of being lost.
A real book of accounts now exists. | 7 paying customers and 49 late-stage opportunities carried into August, versus zero at the start.',
  gaps = 'Order value is the primary gap. | At EUR 291 average, even a good month of orders lands far short of EUR 5,000. Three of seven orders were under EUR 200.
Waiting for 1st order is where revenue stalls. | 32 accounts reached it; 3 ordered (9%), 10 were lost, 19 are still waiting.
There is no deadline in the close. | Open accounts have been sitting in that stage a median of 13 days, one for 40 days. Nothing forces a decision.
Half of all real losses are silence, not rejection. | 74 of 152 lost accounts were ghosted after engaging, the single largest loss reason.
No customer was asked to buy twice. | Zero repeat revenue in the period. All 7 customers are first-order only.',
  plan = '## 1. Minimum order quantity
why: orders too small to be worth fulfilling
- Set a wholesale minimum of 12 kg per order, presented as the entry point to trade pricing rather than a restriction.
- Three of seven July orders fell below it; the two smallest were EUR 38 and EUR 69.
- Small accounts are not turned away: they are routed to the sample track and re-approached at the minimum.
impact: removes the sub-EUR 150 tail and lifts the floor of every future order.

## 2. Free shipping threshold
why: no reason to add one more bag
- Free delivery above a set order value, positioned just above the current average order.
- Shipping is the most visible cost to a cafe buyer, so the threshold reliably pulls order size upward.
- Stated in the first quote, not offered as a concession later.
impact: +15-25% on average order value, concentrated in the EUR 150-350 band.

## 3. Starter bundles and a first-order incentive
why: the buyer has to design their own first order
- Two or three pre-built starter bundles at fixed prices, so ordering is a single yes rather than a menu decision.
- A time-limited first-order discount that expires, giving the close a deadline the pipeline currently lacks.
- This is the direct fix for the 19 accounts sitting in waiting-for-first-order with nothing forcing a decision.
impact: lifts first-order conversion from 9% toward 25% and raises the mix.

## 4. A reorder offer for existing customers
why: zero repeat revenue
- A defined reorder trigger 21-30 days after delivery, when the first order is running out.
- A standing incentive to reorder at a larger volume: better price per kg at the next tier.
- Seven customers exist today and none has been asked to buy again.
impact: a second revenue line worth roughly EUR 1,200 a month from the current customer base alone.',
  updated_at = now()
FROM public.clients c
WHERE c.id = f.client_id AND c.name ILIKE 'father%';

-- Liga os blocos novos SÓ para o Summit, na ordem da revisão.
INSERT INTO public.client_portal_sections (client_id, section_key, visible, sort_order)
SELECT c.id, v.section_key, true, v.sort_order
FROM public.clients c
CROSS JOIN (VALUES
  ('account_header', 10),
  ('strategy_focus', 15),
  ('revenue_target', 16),
  ('wins_gaps', 17),
  ('orders_list', 18),
  ('plan_next', 19)
) AS v(section_key, sort_order)
WHERE c.name ILIKE 'father%'
ON CONFLICT (client_id, section_key) DO UPDATE
  SET visible = EXCLUDED.visible,
      sort_order = EXCLUDED.sort_order,
      updated_at = now();
