-- Telefone da pessoa, usado para abrir a conversa do WhatsApp direto no
-- destinatário: cobrança de nota fiscal no painel de pendências e pedido dos
-- dados que faltam para gerar o contrato.
--
-- Fica em contract_drafts, junto do resto da ficha administrativa (nome, CNPJ,
-- endereço, valor), e não em profiles: é dado de cadastro administrativo, que
-- só o Financeiro edita, e não atributo de conta de usuário.
--
-- Texto livre de propósito. A normalização (dígitos e DDI) acontece na
-- aplicação, em src/lib/whatsapp.ts, para o admin poder digitar como preferir.
alter table public.contract_drafts
  add column if not exists telefone text;

comment on column public.contract_drafts.telefone is
  'Telefone/WhatsApp da pessoa. Texto livre; normalizado na aplicação.';
