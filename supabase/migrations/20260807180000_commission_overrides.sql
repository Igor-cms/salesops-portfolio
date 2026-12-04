-- Comissão ajustada à mão pelo Financeiro, por pessoa e competência.
--
-- O cálculo pelas regras continua sendo a verdade de origem: o valor daqui NÃO
-- o substitui no banco, ele o sobrepõe na hora de pagar. Guardamos os dois para
-- a divergência ficar visível — a tela mostra o ajuste com aviso e diz quanto
-- as regras tinham calculado.
--
-- Tabela separada de commission_confirmations de propósito: lá a pessoa que
-- recebe tem UPDATE da própria linha, e ninguém deve poder editar o valor da
-- própria comissão. Aqui só gestor escreve.

CREATE TABLE public.commission_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Competência: primeiro dia do mês.
  reference_month date NOT NULL,
  -- Valor da COMISSÃO (sem o valor fixo, que vem da ficha).
  valor numeric NOT NULL,
  -- Quanto as regras tinham calculado quando o ajuste foi feito, para a tela
  -- poder mostrar "ajustado de X para Y" sem recalcular o passado.
  valor_calculado numeric,
  motivo text,
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, reference_month)
);

COMMENT ON TABLE public.commission_overrides IS
  'Comissão ajustada manualmente pelo Financeiro; sobrepõe o cálculo por regras.';

CREATE INDEX commission_overrides_month_idx
  ON public.commission_overrides (reference_month);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_overrides TO authenticated;
GRANT ALL ON public.commission_overrides TO service_role;

ALTER TABLE public.commission_overrides ENABLE ROW LEVEL SECURITY;

-- A pessoa vê o próprio ajuste: é o valor que ela confirma no modal e na página
-- de Comissões. Ver, e só.
CREATE POLICY "Users read own commission override"
  ON public.commission_overrides FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

CREATE POLICY "Managers manage commission overrides"
  ON public.commission_overrides FOR ALL TO authenticated
  USING (public.can_confirm_commissions(auth.uid()))
  WITH CHECK (public.can_confirm_commissions(auth.uid()));

CREATE TRIGGER commission_overrides_updated_at
BEFORE UPDATE ON public.commission_overrides
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
