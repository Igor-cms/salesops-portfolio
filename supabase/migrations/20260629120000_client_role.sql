-- Painel da Conta (client portal): novo papel para o cliente externo (roasteria).
-- O usuário com role 'client' é associado a 1 client_id via client_user_assignments
-- e reaproveita o RLS existente (has_client_access) como qualquer não-manager.
--
-- IMPORTANTE: ALTER TYPE ... ADD VALUE precisa ficar SOZINHO numa migration
-- (Postgres não deixa usar o novo valor na mesma transação que o cria).
-- Qualquer policy/uso de 'client'::app_role vai em migrations posteriores.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'client';
