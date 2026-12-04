-- Permite que todos os usuários aprovados vejam os perfis de outros usuários aprovados
-- Isso é necessário para exibir nomes de vendedores na tabela "Vendas de Hoje"
-- e para a página /team funcionar para todos os membros

CREATE POLICY "Approved users can view approved profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  -- O usuário logado precisa estar aprovado
  public.is_approved(auth.uid())
  -- E só pode ver perfis de outros usuários aprovados
  AND is_approved = true
);