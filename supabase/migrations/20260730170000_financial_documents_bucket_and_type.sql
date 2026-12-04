-- Fase 1 da area administrativa de documentos: destravar o upload.
--
-- A aba Documentos do Financeiro nunca funcionou neste projeto Supabase:
-- financial_documents tem 0 linhas porque o bucket 'financial-documents'
-- NAO EXISTE. Ele era criado pela migration 20260120184743, que nunca rodou
-- aqui (a tabela veio pelo dump da migracao de projeto, o bucket nao). As
-- policies de storage owner-only ja existem desde
-- 20260707120000_financial_owner_only_rls.sql — falta so o bucket.
INSERT INTO storage.buckets (id, name, public)
VALUES ('financial-documents', 'financial-documents', false)
ON CONFLICT (id) DO NOTHING;

-- O CHECK original nao previa 'comprovante_pagamento', mas a UI ja oferece
-- esse tipo e document_requirements o exige (employee/comprovante_pagamento/
-- monthly). Sem isso, todo comprovante de pagamento falharia no insert mesmo
-- com o bucket criado.
ALTER TABLE public.financial_documents
  DROP CONSTRAINT IF EXISTS financial_documents_type_check;

ALTER TABLE public.financial_documents
  ADD CONSTRAINT financial_documents_type_check
  CHECK (type = ANY (ARRAY[
    'nota_fiscal'::text,
    'contrato_trabalho'::text,
    'comprovante_pagamento'::text,
    'invoice'::text,
    'recibo'::text,
    'outros'::text
  ]));
