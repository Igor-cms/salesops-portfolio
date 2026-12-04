-- Comprovante de pagamento nem sempre é arquivo: muitas vezes é um link (extrato
-- do banco, recibo da plataforma de pagamento). Esses casos passam a ser
-- registrados como URL, sem nada no storage.
--
-- external_url e file_path são mutuamente exclusivos: ou o documento é um
-- arquivo no bucket, ou é um link. A restrição existe para o código não ter que
-- adivinhar qual dos dois vale quando os dois estiverem preenchidos.
alter table public.financial_documents
  add column if not exists external_url text;

-- file_path deixa de ser obrigatório: um link não tem arquivo.
alter table public.financial_documents
  alter column file_path drop not null;

comment on column public.financial_documents.external_url is
  'URL externa, quando o documento é um link em vez de arquivo. Exclusivo com file_path.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'financial_documents_arquivo_ou_link'
  ) then
    alter table public.financial_documents
      add constraint financial_documents_arquivo_ou_link
      check (
        (file_path is not null and external_url is null)
        or (file_path is null and external_url is not null)
      );
  end if;
end $$;
