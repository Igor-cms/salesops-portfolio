UPDATE public.daily_checkin_logs
SET checkout_orders_achieved = 0,
    updated_at = now()
WHERE log_date >= '2026-04-01'
  AND log_date <= '2026-04-30'
  AND checkout_orders_achieved IS NOT NULL
  AND checkout_orders_achieved <> 0;