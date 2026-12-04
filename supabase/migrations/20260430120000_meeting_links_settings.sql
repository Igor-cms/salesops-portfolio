-- Seed default meeting_links configuration for the Check-in / Check-out button
INSERT INTO public.app_settings (key, value)
VALUES (
  'meeting_links',
  jsonb_build_object(
    'checkin', jsonb_build_object(
      'label', 'Check-in',
      'link', 'https://meet.google.com/cxg-csqf-oaa',
      'startHour', 7,
      'startMinute', 15
    ),
    'checkout', jsonb_build_object(
      'label', 'Check-out',
      'link', 'https://meet.google.com/ten-asaq-swx',
      'startHour', 12,
      'startMinute', 45
    ),
    'checkout_friday', jsonb_build_object(
      'label', 'Check-out (Sexta)',
      'link', 'https://meet.google.com/pao-ugbm-hrb',
      'startHour', 12,
      'startMinute', 15
    )
  )
)
ON CONFLICT (key) DO NOTHING;
