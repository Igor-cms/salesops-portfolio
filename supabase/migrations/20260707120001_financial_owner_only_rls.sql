-- Financeiro passa a ser EXCLUSIVO do owner.
-- Antes: owner OR manager OR developer (policies originais) + "Managers can manage" (manager).
-- Agora: apenas has_role(uid,'owner'). Não mexe em commission_rules (lida por vendedores).

-- Tabelas financeiras sensíveis (custos de pessoal, transações, impostos, documentos).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'personnel_costs','financial_transactions','taxes','financial_documents'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Remove a policy ampla de manager adicionada em 20260515150945.
    EXECUTE format('DROP POLICY IF EXISTS "Managers can manage %1$I" ON public.%1$I', t);
    -- Nova policy owner-only cobrindo SELECT/INSERT/UPDATE/DELETE.
    EXECUTE format('DROP POLICY IF EXISTS "Owner only %1$I" ON public.%1$I', t);
    EXECUTE format(
      'CREATE POLICY "Owner only %1$I" ON public.%1$I FOR ALL TO authenticated '
      'USING (public.has_role(auth.uid(), ''owner''::app_role)) '
      'WITH CHECK (public.has_role(auth.uid(), ''owner''::app_role))', t);
  END LOOP;
END $$;

-- Remove as policies originais "Financial managers can ..." (owner OR manager OR developer).
DROP POLICY IF EXISTS "Financial managers can view personnel costs"   ON public.personnel_costs;
DROP POLICY IF EXISTS "Financial managers can insert personnel costs" ON public.personnel_costs;
DROP POLICY IF EXISTS "Financial managers can update personnel costs" ON public.personnel_costs;
DROP POLICY IF EXISTS "Financial managers can delete personnel costs" ON public.personnel_costs;

DROP POLICY IF EXISTS "Financial managers can view transactions"   ON public.financial_transactions;
DROP POLICY IF EXISTS "Financial managers can insert transactions" ON public.financial_transactions;
DROP POLICY IF EXISTS "Financial managers can update transactions" ON public.financial_transactions;
DROP POLICY IF EXISTS "Financial managers can delete transactions" ON public.financial_transactions;

DROP POLICY IF EXISTS "Financial managers can view taxes"   ON public.taxes;
DROP POLICY IF EXISTS "Financial managers can insert taxes" ON public.taxes;
DROP POLICY IF EXISTS "Financial managers can update taxes" ON public.taxes;
DROP POLICY IF EXISTS "Financial managers can delete taxes" ON public.taxes;

DROP POLICY IF EXISTS "Financial managers can view documents"   ON public.financial_documents;
DROP POLICY IF EXISTS "Financial managers can insert documents" ON public.financial_documents;
DROP POLICY IF EXISTS "Financial managers can update documents" ON public.financial_documents;
DROP POLICY IF EXISTS "Financial managers can delete documents" ON public.financial_documents;

-- Storage: bucket privado 'financial-documents' também fica owner-only.
DROP POLICY IF EXISTS "Financial managers can view financial documents"   ON storage.objects;
DROP POLICY IF EXISTS "Financial managers can upload financial documents" ON storage.objects;
DROP POLICY IF EXISTS "Financial managers can update financial documents" ON storage.objects;
DROP POLICY IF EXISTS "Financial managers can delete financial documents" ON storage.objects;

CREATE POLICY "Owner only view financial documents"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'financial-documents' AND public.has_role(auth.uid(), 'owner'::app_role));

CREATE POLICY "Owner only upload financial documents"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'financial-documents' AND public.has_role(auth.uid(), 'owner'::app_role));

CREATE POLICY "Owner only update financial documents"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'financial-documents' AND public.has_role(auth.uid(), 'owner'::app_role));

CREATE POLICY "Owner only delete financial documents"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'financial-documents' AND public.has_role(auth.uid(), 'owner'::app_role));
