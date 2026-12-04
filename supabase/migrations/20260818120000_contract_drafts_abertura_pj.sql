-- Data de abertura do PJ, para quem abriu o CNPJ depois de entrar na empresa.
--
-- Sem isso, a cobrança de nota fiscal começava no mês seguinte à ENTRADA, e
-- quem passou os primeiros meses sem CNPJ aparecia devendo notas que não tinha
-- como emitir.
--
-- Vale só para a NOTA FISCAL. Contrato e comprovante de pagamento continuam
-- ancorados na data de entrada: o contrato é assinado quando a pessoa começa, e
-- o pagamento existe desde o primeiro mês, com CNPJ ou sem.

alter table public.contract_drafts
  add column if not exists pj_apos_entrada boolean,
  add column if not exists pj_data_abertura date;

comment on column public.contract_drafts.pj_apos_entrada is
  'Resposta do formulário: o PJ foi aberto depois da entrada? Guardada à parte '
  'da data para não perder o "sim" enquanto quem preenche ainda busca a data.';

comment on column public.contract_drafts.pj_data_abertura is
  'Abertura do CNPJ. Quando posterior à entrada, é daqui que a cobrança de nota '
  'fiscal passa a contar — a partir do próprio mês da abertura.';
