-- Auditoria do fluxo de sugestões
-- Rodar no SQL Editor do Supabase (projeto de produção).
-- Todas as queries abaixo são READ-ONLY, exceto o bloco final (INSERT) que está comentado.

-- 1) Developers e owners atualmente cadastrados em user_roles.
--    Quem NÃO aparecer aqui não vai bater na RLS "Owner and Developer can view all suggestions".
SELECT ur.user_id, p.email, p.full_name, ur.role, ur.created_at
FROM public.user_roles ur
JOIN public.profiles p ON p.id = ur.user_id
WHERE ur.role IN ('developer', 'owner')
ORDER BY ur.role, p.email;

-- 2) Profiles sem nenhum role atribuído.
--    Se um "developer" reclamou de não ver sugestões, procure o email dele aqui.
SELECT p.id, p.email, p.full_name, p.is_active, p.is_approved
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
WHERE ur.id IS NULL
ORDER BY p.email;

-- 3) Sugestões agrupadas por autor (total + primeira/última).
--    Cruzar com a lista de quem reclamou de não conseguir enviar: se total=0, falhou em criar.
SELECT s.user_id,
       p.email,
       p.full_name,
       COUNT(*) AS total,
       MIN(s.created_at) AS first_at,
       MAX(s.created_at) AS last_at
FROM public.suggestions s
LEFT JOIN public.profiles p ON p.id = s.user_id
GROUP BY s.user_id, p.email, p.full_name
ORDER BY total DESC;

-- 4) Policies RLS ativas na tabela suggestions (conferir se incluem developer).
SELECT policyname, cmd, permissive, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'suggestions'
ORDER BY cmd, policyname;

-- 5) Policies RLS no bucket de storage suggestion-screenshots.
--    Se a criação de sugestão com screenshot falha, provavelmente falta policy de INSERT
--    para authenticated neste bucket.
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND (qual ILIKE '%suggestion-screenshots%' OR with_check ILIKE '%suggestion-screenshots%');

-- 6) Verificar se a função has_role está na versão com fallback de manager.
SELECT pg_get_functiondef(oid)
FROM pg_proc
WHERE proname = 'has_role' AND pronamespace = 'public'::regnamespace;

-- 7) Constraints ativas em suggestions.status (deve aceitar pending/in_progress/done/future/rejected).
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.suggestions'::regclass
  AND contype = 'c';


-- --------------------------------------------------------------------------
-- FIX MANUAL: cadastrar developers faltantes.
-- Substituir '<uuid>' pelo profiles.id retornado na query (2).
-- Descomentar apenas após validação.
-- --------------------------------------------------------------------------
-- INSERT INTO public.user_roles (user_id, role)
-- VALUES
--   ('<uuid-do-developer-1>', 'developer'),
--   ('<uuid-do-developer-2>', 'developer')
-- ON CONFLICT (user_id, role) DO NOTHING;
