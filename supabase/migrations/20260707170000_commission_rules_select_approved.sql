-- "Minhas Comissões" zerada para sales_reps: commission_rules só tinha SELECT
-- para managers (has_role 'manager' = manager/owner/developer). Para qualquer
-- sales_rep o RLS devolvia 0 regras em silêncio, então resolveRuleForUser()
-- não achava regra nenhuma e todos os valores/contadores zeravam — enquanto a
-- Visão Geral (vista por managers) calculava certo com os mesmos dados.
--
-- Correção: liberar LEITURA das regras para todo usuário interno aprovado,
-- no mesmo padrão de user_roles/profiles ("Approved users can view ...").
-- Escrita continua restrita a managers; a política restritiva
-- deny_external_client_commission_rules segue bloqueando clientes do portal.
CREATE POLICY "Approved users can view commission rules"
  ON public.commission_rules
  FOR SELECT
  USING (is_approved_user(auth.uid()));
