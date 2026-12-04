-- SELECT: developers veem todas as sugestões
CREATE POLICY "Developers can view all suggestions"
ON public.suggestions
FOR SELECT
USING (public.has_role(auth.uid(), 'developer'));

-- UPDATE: developers podem responder/atualizar
CREATE POLICY "Developers can update all suggestions"
ON public.suggestions
FOR UPDATE
USING (public.has_role(auth.uid(), 'developer'));

-- DELETE: owner e developer podem excluir
CREATE POLICY "Owner and Developer can delete suggestions"
ON public.suggestions
FOR DELETE
USING (public.is_owner(auth.uid()) OR public.has_role(auth.uid(), 'developer'));