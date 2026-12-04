-- Remover constraint existente
ALTER TABLE public.commission_rules 
  DROP CONSTRAINT IF EXISTS commission_rules_scope_check;

-- Adicionar nova constraint com 'specific_role'
ALTER TABLE public.commission_rules 
  ADD CONSTRAINT commission_rules_scope_check 
  CHECK (scope IN ('global', 'specific_user', 'specific_role'));

-- Adicionar coluna para armazenar o role alvo
ALTER TABLE public.commission_rules 
  ADD COLUMN IF NOT EXISTS target_role public.app_role;