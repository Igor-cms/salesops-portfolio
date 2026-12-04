// Envio da própria nota fiscal pelo usuário.
//
// Mora aqui porque duas telas fazem o mesmo envio — a Área Pessoal e o alerta
// de pendência que aparece depois do check-in. Se cada uma montasse o caminho
// do arquivo por conta, bastaria uma divergir para o upload passar a bater na
// policy de storage, que exige a pasta do próprio usuário.
import { supabase } from '@/integrations/supabase/client';

/**
 * Avisa que um check-in ou check-out acabou de ser registrado.
 *
 * É um evento de janela, e não um callback, porque os diálogos de check-in são
 * montados em mais de um lugar: o popup automático do AppLayout e a página de
 * Check-ins, que monta o próprio. Quem dispara é o diálogo — assim qualquer
 * tela nova que o use já entra coberta. Realtime não serve aqui: a tabela
 * daily_checkin_logs não está na publicação supabase_realtime.
 */
export const CHECKIN_DONE_EVENT = 'salesops:checkin-completed';

/** Qual dos dois acabou de acontecer. Quem ouve decide se se importa. */
export type CheckinKind = 'checkin' | 'checkout';

export function notifyCheckinCompleted(kind: CheckinKind = 'checkin') {
  window.dispatchEvent(new CustomEvent(CHECKIN_DONE_EVENT, { detail: { kind } }));
}

/** Tipos que o usuário pode anexar. */
export const NF_ACCEPT = '.pdf,.png,.jpg,.jpeg';
export const NF_MAX_MB = 20;

export class NotaFiscalTooLargeError extends Error {
  constructor() {
    super(`Arquivo muito grande (máx. ${NF_MAX_MB}MB)`);
    this.name = 'NotaFiscalTooLargeError';
  }
}

/**
 * Sobe a nota fiscal e registra o documento.
 *
 * @param monthKey competência 'yyyy-MM'.
 * @throws NotaFiscalTooLargeError quando o arquivo passa do limite.
 */
export async function uploadNotaFiscal(
  userId: string,
  monthKey: string,
  file: File,
): Promise<void> {
  if (file.size > NF_MAX_MB * 1024 * 1024) {
    throw new NotaFiscalTooLargeError();
  }

  // Pasta do próprio usuário: é o que a policy de INSERT do storage exige
  // (migration 20260805190000).
  const ext = file.name.includes('.')
    ? file.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '')
    : '';
  const filePath = `nota_fiscal/${userId}/${Date.now()}${ext ? `.${ext}` : ''}`;

  const { error: upErr } = await supabase.storage
    .from('financial-documents')
    .upload(filePath, file);
  if (upErr) throw upErr;

  const { error: dbErr } = await supabase.from('financial_documents').insert({
    type: 'nota_fiscal',
    name: file.name,
    file_path: filePath,
    file_type: file.type || null,
    file_size: file.size,
    reference_month: `${monthKey}-01`,
    user_id: userId,
    created_by: userId,
  } as never);
  if (dbErr) throw dbErr;
}
