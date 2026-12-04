-- Confirmação da comissão do mês, a quatro mãos: a pessoa que recebe diz que o
-- valor está certo, e o gestor confirma que é isso mesmo que vai ser pago.
--
-- Uma linha por pessoa e por competência (mês de referência, sempre no dia 1).
-- Os dois lados escrevem na MESMA linha, cada um no seu par de colunas — daí o
-- trigger no fim: sem ele, quem recebe poderia marcar a própria confirmação de
-- gestor pela API, já que a policy de UPDATE é por linha, não por coluna.
--
-- O valor da comissão não é copiado para cá de propósito: ele é sempre
-- recalculado a partir das regras. O que fica registrado é a CONCORDÂNCIA, e,
-- quando ela não existe, os números que a pessoa afirma serem os corretos.

CREATE TABLE public.commission_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Competência: primeiro dia do mês a que a comissão se refere.
  reference_month date NOT NULL,

  -- Lado de quem recebe.
  employee_status text CHECK (employee_status IN ('correto', 'contestado')),
  employee_confirmed_at timestamptz,
  employee_note text,
  -- Valores que a pessoa afirma serem os corretos, quando contesta:
  -- { "leads": 300, "meetings": 0, "deals": 375.93, "fixo": 3000 }.
  employee_corrections jsonb,

  -- Lado do gestor.
  manager_confirmed_by uuid REFERENCES public.profiles(id),
  manager_confirmed_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  UNIQUE (profile_id, reference_month)
);

COMMENT ON TABLE public.commission_confirmations IS
  'Confirmação da comissão do mês pela pessoa que recebe e pelo gestor.';
COMMENT ON COLUMN public.commission_confirmations.reference_month IS
  'Competência da comissão, sempre no primeiro dia do mês.';

CREATE INDEX commission_confirmations_month_idx
  ON public.commission_confirmations (reference_month);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_confirmations TO authenticated;
GRANT ALL ON public.commission_confirmations TO service_role;

ALTER TABLE public.commission_confirmations ENABLE ROW LEVEL SECURITY;

-- Quem vê a comissão de todo mundo (a Visão Geral de Comissões) também confirma.
CREATE OR REPLACE FUNCTION public.can_confirm_commissions(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'owner'::app_role)
      OR public.has_role(_user_id, 'manager'::app_role)
      OR public.has_role(_user_id, 'developer'::app_role);
$$;

CREATE POLICY "Users read own commission confirmation"
  ON public.commission_confirmations FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

CREATE POLICY "Users create own commission confirmation"
  ON public.commission_confirmations FOR INSERT TO authenticated
  WITH CHECK (profile_id = auth.uid());

CREATE POLICY "Users update own commission confirmation"
  ON public.commission_confirmations FOR UPDATE TO authenticated
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());

CREATE POLICY "Managers read all commission confirmations"
  ON public.commission_confirmations FOR SELECT TO authenticated
  USING (public.can_confirm_commissions(auth.uid()));

CREATE POLICY "Managers create commission confirmations"
  ON public.commission_confirmations FOR INSERT TO authenticated
  WITH CHECK (public.can_confirm_commissions(auth.uid()));

CREATE POLICY "Managers update commission confirmations"
  ON public.commission_confirmations FOR UPDATE TO authenticated
  USING (public.can_confirm_commissions(auth.uid()))
  WITH CHECK (public.can_confirm_commissions(auth.uid()));

-- Só gestor mexe no par de colunas do gestor. Vale para INSERT e UPDATE: a
-- policy autoriza a LINHA, este trigger cuida das COLUNAS.
CREATE OR REPLACE FUNCTION public.guard_commission_manager_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.manager_confirmed_by IS NOT NULL OR NEW.manager_confirmed_at IS NOT NULL)
       AND NOT public.can_confirm_commissions(auth.uid()) THEN
      RAISE EXCEPTION 'Somente gestores confirmam a comissão';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.manager_confirmed_by IS DISTINCT FROM OLD.manager_confirmed_by
      OR NEW.manager_confirmed_at IS DISTINCT FROM OLD.manager_confirmed_at)
     AND NOT public.can_confirm_commissions(auth.uid()) THEN
    RAISE EXCEPTION 'Somente gestores confirmam a comissão';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER commission_confirmations_guard_manager_fields
BEFORE INSERT OR UPDATE ON public.commission_confirmations
FOR EACH ROW EXECUTE FUNCTION public.guard_commission_manager_fields();

CREATE TRIGGER commission_confirmations_updated_at
BEFORE UPDATE ON public.commission_confirmations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
