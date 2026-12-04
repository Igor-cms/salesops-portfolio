-- Aviso de comprovante de pagamento: registra que a pessoa JÁ VIU o comprovante
-- que o Financeiro anexou.
--
-- Fica em tabela própria, e não numa coluna de financial_documents, porque o
-- usuário não tem (nem deve ter) UPDATE naquela tabela: uma vez entregue, o
-- documento não é editado por quem recebe. Aqui ele só insere a própria linha.

CREATE TABLE public.payment_receipt_acks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.financial_documents(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, profile_id)
);

COMMENT ON TABLE public.payment_receipt_acks IS
  'Confirmação de leitura do comprovante de pagamento pela pessoa que recebeu.';

GRANT SELECT, INSERT ON public.payment_receipt_acks TO authenticated;
GRANT ALL ON public.payment_receipt_acks TO service_role;

ALTER TABLE public.payment_receipt_acks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own receipt acks"
  ON public.payment_receipt_acks FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

CREATE POLICY "Users create own receipt acks"
  ON public.payment_receipt_acks FOR INSERT TO authenticated
  WITH CHECK (profile_id = auth.uid());

-- Quem paga precisa enxergar quem já viu.
CREATE POLICY "Managers read receipt acks"
  ON public.payment_receipt_acks FOR SELECT TO authenticated
  USING (public.can_confirm_commissions(auth.uid()));
