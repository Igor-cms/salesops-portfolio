-- Add a configurable `days` array (0=Sun..6=Sat) to each meeting_links slot
UPDATE public.app_settings
SET value = jsonb_set(value, '{checkin,days}', '[1,2,3,4,5]'::jsonb, true),
    updated_at = now()
WHERE key = 'meeting_links'
  AND (value->'checkin' IS NOT NULL)
  AND NOT (value->'checkin' ? 'days');

UPDATE public.app_settings
SET value = jsonb_set(value, '{checkout,days}', '[1,2,3,4]'::jsonb, true),
    updated_at = now()
WHERE key = 'meeting_links'
  AND (value->'checkout' IS NOT NULL)
  AND NOT (value->'checkout' ? 'days');

UPDATE public.app_settings
SET value = jsonb_set(value, '{checkout_friday,days}', '[5]'::jsonb, true),
    updated_at = now()
WHERE key = 'meeting_links'
  AND (value->'checkout_friday' IS NOT NULL)
  AND NOT (value->'checkout_friday' ? 'days');

-- Also seed the row in case the previous migration was skipped
INSERT INTO public.app_settings (key, value)
VALUES (
  'meeting_links',
  jsonb_build_object(
    'checkin', jsonb_build_object(
      'label', 'Check-in',
      'link', 'https://meet.google.com/cxg-csqf-oaa',
      'startHour', 7,
      'startMinute', 15,
      'days', jsonb_build_array(1,2,3,4,5)
    ),
    'checkout', jsonb_build_object(
      'label', 'Check-out',
      'link', 'https://meet.google.com/ten-asaq-swx',
      'startHour', 12,
      'startMinute', 45,
      'days', jsonb_build_array(1,2,3,4)
    ),
    'checkout_friday', jsonb_build_object(
      'label', 'Check-out (Sexta)',
      'link', 'https://meet.google.com/pao-ugbm-hrb',
      'startHour', 12,
      'startMinute', 15,
      'days', jsonb_build_array(5)
    )
  )
)
ON CONFLICT (key) DO NOTHING;
