-- Nome completo da pessoa na ficha administrativa.
--
-- profiles.full_name e o nome de usuario da plataforma. O nome do contrato pode
-- ser diferente e nao deve sobrescrever esse campo, por isso fica na ficha.
--
-- Diferente de contratada_nome, que e a razao social da PJ contratada.
ALTER TABLE public.contract_drafts
  ADD COLUMN IF NOT EXISTS nome_completo TEXT;
