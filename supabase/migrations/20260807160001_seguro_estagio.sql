-- Seguro contra acidentes pessoais do estagiário (art. 9º, IV, da Lei
-- 11.788/2008). É documento de entrega única, como o contrato, e só existe para
-- quem tem vínculo de estágio.
--
-- Ocupa a mesma coluna da nota fiscal no painel: NF é assunto de PJ, seguro é
-- de estagiário, e ninguém é os dois ao mesmo tempo.
alter table public.financial_documents
  drop constraint if exists financial_documents_type_check;

alter table public.financial_documents
  add constraint financial_documents_type_check
  check (type = any (array[
    'nota_fiscal',
    'contrato_trabalho',
    'comprovante_pagamento',
    'seguro_estagio',
    'invoice',
    'recibo',
    'outros'
  ]::text[]));

insert into public.document_requirements (entity_type, document_type, frequency, is_active)
select 'employee', 'seguro_estagio', 'once', true
where not exists (
  select 1 from public.document_requirements
  where entity_type = 'employee' and document_type = 'seguro_estagio'
);
