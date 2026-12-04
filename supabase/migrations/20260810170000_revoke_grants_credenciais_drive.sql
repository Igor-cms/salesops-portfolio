-- Tira de anon e authenticated os privilégios sobre as tabelas que guardam
-- refresh token do Google.
--
-- Por que era preciso: o Supabase aplica ALTER DEFAULT PRIVILEGES no schema
-- public, então toda tabela nova nasce com SELECT/INSERT/UPDATE/DELETE para
-- anon e authenticated — mesmo sem nenhum GRANT escrito na migration que a
-- criou. As migrations de drive_sync_auth (20260810120000) e kb_drive_auth
-- (20260810160000) dizem em comentário que não davam GRANT a authenticated;
-- estavam erradas, o privilégio veio do padrão.
--
-- Na prática o segredo não estava exposto: RLS ligada sem nenhuma policy
-- devolve zero linhas para qualquer um que não seja service_role, e foi isso
-- que um teste com SET ROLE authenticated mostrou — leitura permitida, zero
-- linhas retornadas.
--
-- Mas apoiar o sigilo de um refresh token em UMA camada só é frágil: bastaria
-- alguém acrescentar uma policy permissiva depois, sem perceber o que a tabela
-- guarda, para o token passar a ser legível por qualquer pessoa logada. Sem o
-- privilégio, nem uma policy errada abriria a porta.
--
-- service_role não é afetado: tem GRANT ALL explícito e ignora RLS.

REVOKE ALL ON public.drive_sync_auth FROM anon, authenticated;
REVOKE ALL ON public.kb_drive_auth FROM anon, authenticated;
