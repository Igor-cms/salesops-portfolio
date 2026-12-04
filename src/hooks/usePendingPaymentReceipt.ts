// Comprovante de pagamento que a pessoa ainda não viu.
//
// Sem join no banco de propósito: são duas listas curtas (os comprovantes da
// própria pessoa e os avisos que ela já fechou), e a diferença sai em memória.
// Isso evita depender de uma relação declarada entre as duas tabelas.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { PaymentReceipt } from '@/components/checkin/PaymentReceiptAlertDialog';
import type { CustomTableClient } from './dbTypeBoundary';

// payment_receipt_acks é tabela nova, ainda fora do types.ts gerado.
const db = supabase as unknown as CustomTableClient;

interface ReceiptAckRow {
  document_id: string;
  profile_id: string;
}

export function usePendingPaymentReceipt(userId: string | undefined) {
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [saving, setSaving] = useState(false);

  const evaluate = useCallback(async () => {
    if (!userId) return;

    const [docsRes, acksRes] = await Promise.all([
      // Via `db`: external_url ainda não está no types.ts gerado. O comprovante
      // pode ser link em vez de arquivo, e o aviso precisa saber disso.
      db
        .from<PaymentReceipt>('financial_documents')
        .select('id, name, file_path, external_url, reference_month')
        .eq('user_id', userId)
        .eq('type', 'comprovante_pagamento')
        .order('created_at', { ascending: false }),
      db.from<ReceiptAckRow>('payment_receipt_acks').select('document_id').eq('profile_id', userId),
    ]);

    if (docsRes.error) {
      console.error('Erro ao buscar comprovantes:', docsRes.error);
      return;
    }
    const vistos = new Set<string>(
      (acksRes.data ?? []).map((a) => a.document_id),
    );
    // O mais recente primeiro: se houver mais de um pendente, os outros
    // aparecem nas próximas vezes, um aviso por vez.
    const pending = (docsRes.data ?? []).find((d) => !vistos.has(d.id));
    setReceipt(pending ?? null);
  }, [userId]);

  useEffect(() => {
    void evaluate();
  }, [evaluate]);

  const acknowledge = useCallback(async () => {
    if (!receipt || !userId) return;
    setSaving(true);
    try {
      const { error } = await db
        .from<ReceiptAckRow>('payment_receipt_acks')
        .insert({ document_id: receipt.id, profile_id: userId });
      // Corrida com outra aba cai no unique — o aviso já foi dado, segue o jogo.
      if (error && error.code !== '23505') throw error;
      setReceipt(null);
    } catch (err) {
      console.error('Erro ao registrar leitura do comprovante:', err);
      // Fecha assim mesmo: insistir no modal por causa de erro de gravação
      // prenderia a pessoa na tela.
      setReceipt(null);
    } finally {
      setSaving(false);
    }
  }, [receipt, userId]);

  return { receipt, saving, acknowledge, evaluate };
}
