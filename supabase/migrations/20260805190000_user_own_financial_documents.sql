-- Área Pessoal › Documentos: a pessoa passa a ver os próprios documentos e a
-- enviar a própria nota fiscal.
--
-- Tudo aqui é ADIÇÃO. As policies owner-only de financial_documents,
-- contract_drafts e do bucket financial-documents continuam como estão — o
-- Financeiro segue exclusivo do owner.

-- 1) Ler os próprios documentos (contrato, comprovante e NF).
CREATE POLICY "Users read own financial documents"
  ON public.financial_documents
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 2) Enviar SÓ a própria nota fiscal. Sem UPDATE/DELETE de propósito: uma vez
-- entregue, a pessoa não edita nem remove — só o owner mexe.
CREATE POLICY "Users insert own nota fiscal"
  ON public.financial_documents
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND type = 'nota_fiscal');

-- 3) Ler a própria ficha: a aba precisa saber o vínculo (PJ?) e a data de
-- entrada para montar os meses cobrados.
CREATE POLICY "Users read own contract draft"
  ON public.contract_drafts
  FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

-- 4) Storage — leitura. Os arquivos antigos usam path '<tipo>/<timestamp>.ext',
-- sem pasta por usuário, então não dá para autorizar por storage.foldername.
-- Amarramos à tabela: vale para o que já existe e para o que vier.
CREATE POLICY "Users read own financial files"
  ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'financial-documents'
    AND EXISTS (
      SELECT 1 FROM public.financial_documents d
      WHERE d.file_path = storage.objects.name
        AND d.user_id = auth.uid()
    )
  );

-- 5) Storage — envio da NF na pasta do próprio usuário
-- ('nota_fiscal/<user_id>/<timestamp>.<ext>'). O upload do admin não muda: a
-- policy de owner continua valendo para qualquer path.
CREATE POLICY "Users upload own nota fiscal files"
  ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'financial-documents'
    AND (storage.foldername(name))[1] = 'nota_fiscal'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );
