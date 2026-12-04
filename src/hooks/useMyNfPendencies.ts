// Competências de nota fiscal que a PRÓPRIA pessoa deve e já venceram.
//
// Usado pelo alerta que aparece depois do check-in/check-out. Devolve [] para
// quem não é PJ — estagiário não emite nota, e um alerta desses para ele seria
// só ruído.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isNfLate, nfMonthsSince, type NfMonth } from '@/lib/nfMonths';
import type { CustomTableClient } from './dbTypeBoundary';

// contract_drafts ainda não está no types.ts gerado.
const db = supabase as unknown as CustomTableClient;

interface ContractDraftNfFields {
  contract_type: string | null;
  data_inicio: string | null;
  pj_data_abertura: string | null;
}

export function useMyNfPendencies(userId: string | undefined) {
  const [months, setMonths] = useState<NfMonth[]>([]);

  /** Recalcula e DEVOLVE o resultado: quem chama precisa decidir na hora se
   *  abre o alerta, sem esperar o próximo render para ler o estado. */
  const refresh = useCallback(async (): Promise<NfMonth[]> => {
    if (!userId) {
      setMonths([]);
      return [];
    }

    const [draftRes, profileRes, docsRes] = await Promise.all([
      db
        .from<ContractDraftNfFields>('contract_drafts')
        .select('contract_type, data_inicio, pj_data_abertura')
        .eq('profile_id', userId)
        .maybeSingle(),
      supabase.from('profiles').select('created_at').eq('id', userId).maybeSingle(),
      supabase
        .from('financial_documents')
        .select('reference_month')
        .eq('user_id', userId)
        .eq('type', 'nota_fiscal'),
    ]);

    // Só PJ. Aqui a exigência é explícita, ao contrário da Área Pessoal: um
    // modal que trava a tela não deve aparecer por causa de ficha em branco.
    if (draftRes.data?.contract_type !== 'pj') {
      setMonths([]);
      return [];
    }

    const entradaIso: string | null =
      draftRes.data?.data_inicio ??
      (profileRes.data?.created_at ? String(profileRes.data.created_at).slice(0, 10) : null);

    const entregues = new Set(
      (docsRes.data ?? [])
        .filter((d) => d.reference_month)
        .map((d) => String(d.reference_month).slice(0, 7)),
    );

    // PJ aberto depois da entrada encurta a cobrança: sem CNPJ não havia como
    // emitir, e um modal que trava a tela cobrando isso seria pior que inútil.
    const pjAberturaIso: string | null = draftRes.data?.pj_data_abertura
      ? String(draftRes.data.pj_data_abertura).slice(0, 10)
      : null;

    const atrasadas = nfMonthsSince(entradaIso, new Date(), pjAberturaIso)
      .filter((m) => isNfLate(m.key) && !entregues.has(m.key))
      .reverse(); // nfMonthsSince vem do mais recente; cobrar em ordem cronológica lê melhor
    setMonths(atrasadas);
    return atrasadas;
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { months, refresh };
}
