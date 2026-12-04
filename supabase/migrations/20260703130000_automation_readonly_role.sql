-- ============================================================================
-- Role de leitura para automacao externa: automation_readonly
-- ============================================================================
-- Proposito:
--   Role Postgres read-only usada por uma automacao externa (n8n) que consulta
--   este banco via conexao Postgres DIRETA (pooler Supabase, porta 6543) -- NAO
--   via PostgREST/anon key. Ela alimenta o "check" de duplicidade de cafeterias
--   (dado nome + @ do Instagram, ver se a org ja existe no pipe de cada conta).
--
-- Escopo (minimo necessario, NADA alem disso):
--   - SELECT em public.pipedrive_organizations  (nome + custom_fields com o IG)
--   - SELECT em public.pipedrive_fields          (de-para das field_keys de IG)
--   - SELECT (id, name) em public.clients        (distingue a conta: Northstar/
--     Cedar/Harbor/Summit). As demais colunas de clients contem SEGREDOS
--     (pipedrive_api_key, tokens do Google Calendar) e por isso NAO sao
--     concedidas -- o grant de coluna limita o acesso a id e name apenas.
--
-- Por que as policies de RLS abaixo existem:
--   As 3 tabelas tem RLS ativo. Todas as policies pre-existentes dependem de
--   auth.uid() (has_role / has_client_access / is_approved_user), que so tem
--   valor numa sessao autenticada do app. Numa conexao Postgres direta a
--   automation_readonly, auth.uid() e NULL, entao NENHUMA policy existente
--   concede acesso -> a role leria 0 linhas apesar dos GRANTs. Como o papel
--   'postgres' do projeto nao e superuser (nao da para usar BYPASSRLS), a
--   solucao e uma policy permissiva de SELECT escopada exclusivamente
--   `to automation_readonly using (true)`. Por ser escopada a essa role, ela
--   NAO afeta em nada o acesso das roles authenticated/anon do app.
--
-- Idempotente: pode rodar mais de uma vez sem quebrar.
-- NAO altera nem remove as policies das outras roles (authenticated /
-- deny_external_*). So adiciona as automation_ro_select.
-- ============================================================================

-- 1. Role com login (idempotente: nao recria se ja existir).
--    IMPORTANTE: a role e criada SEM senha aqui de proposito -- a senha e um
--    segredo e NAO deve ser versionada no Git. Apos aplicar esta migration
--    (ex.: em um db reset/redeploy), defina a senha real fora da migration:
--        alter role automation_readonly password '<SENHA_REAL>';
--    e cole essa mesma senha na credencial do n8n. Enquanto a senha nao for
--    definida, a role existe mas nao consegue autenticar (login sem senha).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'automation_readonly') then
    create role automation_readonly with login;
  end if;
end $$;

-- 2. GRANTs: schema + as 3 tabelas (clients limitado a id, name)
grant usage on schema public to automation_readonly;
grant select on public.pipedrive_organizations to automation_readonly;
grant select on public.pipedrive_fields to automation_readonly;
grant select (id, name) on public.clients to automation_readonly;

-- 3. Policies de RLS permissivas, escopadas SO a automation_readonly.
--    drop-if-exists antes de create para ficar idempotente.
drop policy if exists automation_ro_select on public.pipedrive_organizations;
create policy automation_ro_select on public.pipedrive_organizations
  for select to automation_readonly using (true);

drop policy if exists automation_ro_select on public.pipedrive_fields;
create policy automation_ro_select on public.pipedrive_fields
  for select to automation_readonly using (true);

drop policy if exists automation_ro_select on public.clients;
create policy automation_ro_select on public.clients
  for select to automation_readonly using (true);
