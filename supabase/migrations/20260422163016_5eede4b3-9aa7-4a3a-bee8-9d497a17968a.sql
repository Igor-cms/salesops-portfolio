ALTER TABLE public.commission_rules
  ALTER COLUMN client_id DROP NOT NULL;

DROP POLICY IF EXISTS "Users can view commission rules for assigned clients" ON public.commission_rules;

CREATE POLICY "Users can view commission rules"
  ON public.commission_rules FOR SELECT
  USING (
    client_id IS NULL
    OR has_client_access(auth.uid(), client_id)
  );