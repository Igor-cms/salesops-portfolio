-- Dados que só o Termo de Compromisso de Estágio exige (Lei 11.788/2008):
-- instituição de ensino, curso, matrícula, supervisor da concedente, professor
-- orientador, jornada, término, auxílio-transporte e apólice do seguro.
--
-- Vai como JSONB numa coluna só, e não como 14 colunas: são campos de um único
-- documento, sempre lidos e gravados juntos, e que não entram em filtro nem em
-- índice. Espalhá-los na tabela deixaria a maioria nula em todo registro PJ.
alter table public.contract_drafts
  add column if not exists estagio jsonb;

comment on column public.contract_drafts.estagio is
  'Campos do Termo de Compromisso de Estágio (Lei 11.788/2008). Nulo quando o vínculo é PJ.';
