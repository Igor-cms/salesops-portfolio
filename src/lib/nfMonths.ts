// Meses em que a nota fiscal do PJ é cobrada.
//
// Regra única do produto: a cobrança começa no mês SEGUINTE ao da entrada —
// quem entra em 25/03 deve a primeira NF em abril. Vive aqui porque duas telas
// dependem dela (a ficha do Financeiro e a Área Pessoal do usuário); se cada
// uma calculasse por conta, o admin cobraria um mês que a pessoa não vê.

/** Competência no formato 'yyyy-MM'. */
export type NfMonthKey = string;

export interface NfMonth {
  /** 'yyyy-MM' — casa com reference_month ('yyyy-MM-01') pelos 7 primeiros chars. */
  key: NfMonthKey;
  /** Primeiro dia do mês, para formatação com date-fns. */
  date: Date;
}

/**
 * Meses cobrados entre a entrada e hoje, do mais recente para o mais antigo.
 * Devolve [] quando não há data de entrada ou quando o mês seguinte ainda não
 * chegou (quem entrou este mês só passa a dever no mês que vem).
 *
 * `pjAberturaIso` cobre quem abriu o CNPJ depois de entrar: a partir daí a
 * cobrança conta do PRÓPRIO mês da abertura, e não do seguinte. Com o CNPJ
 * aberto em 15/03 já dá para emitir a nota de março — diferente da entrada, em
 * que o mês de chegada não é faturado. Abertura anterior ou no mesmo mês da
 * entrada não muda nada: manda a data mais tardia das duas.
 */
export function nfMonthsSince(
  entradaIso?: string | null,
  hoje: Date = new Date(),
  pjAberturaIso?: string | null,
): NfMonth[] {
  if (!entradaIso) return [];
  const year = Number(entradaIso.slice(0, 4));
  const month = Number(entradaIso.slice(5, 7));
  if (!year || !month) return [];

  // Dia 1 do mês seguinte ao da entrada. Meio-dia evita o vaivém de fuso.
  const cursor = new Date(year, month, 1, 12);

  if (pjAberturaIso) {
    const anoPj = Number(pjAberturaIso.slice(0, 4));
    const mesPj = Number(pjAberturaIso.slice(5, 7));
    if (anoPj && mesPj) {
      // `mesPj - 1` é o índice do PRÓPRIO mês da abertura.
      const inicioPj = new Date(anoPj, mesPj - 1, 1, 12);
      if (inicioPj > cursor) cursor.setTime(inicioPj.getTime());
    }
  }

  const limit = new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12);

  const out: NfMonth[] = [];
  while (cursor <= limit) {
    out.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      date: new Date(cursor),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return out.reverse(); // mais recente primeiro
}

// -----------------------------------------------------------------------
// Dois prazos diferentes, de propósito
// -----------------------------------------------------------------------
// NOTA FISCAL: dia 10 do mês SEGUINTE. Quem emite é a pessoa, e o mês em
// curso não pode ser cobrado enquanto está correndo.
//
// COMPROVANTE (e demais documentos mensais): dia 10 da PRÓPRIA competência,
// como sempre foi. Quem anexa é o administrativo, não a pessoa, e o prazo
// apertado é o que faz o setor perceber a pendência ainda dentro do mês.
//
// Já compartilharam a mesma função; separar foi decisão explícita, para
// afrouxar o prazo da nota sem afrouxar o do comprovante junto.

/**
 * Prazo final da NOTA FISCAL: dia 10 do mês SEGUINTE.
 * A nota de agosto pode ser enviada durante agosto e até 10/09.
 *
 * O mês corrente nunca é cobrado dentro dele mesmo: enquanto agosto está
 * correndo, ninguém está atrasado com agosto. Já esteve como "dia 10 da própria
 * competência", o que marcava a nota do mês em curso como atrasada no dia 10
 * daquele mesmo mês — antes, portanto, de o mês sequer terminar.
 */
export function nfDueDate(key: NfMonthKey): Date {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  // `month` é 1-based, então usá-lo como índice já aponta o mês SEGUINTE.
  // Dezembro (12) vira janeiro do ano seguinte sozinho, que é o que se quer.
  return new Date(year, month, 10);
}

/**
 * Atrasada só a partir do dia 11 do mês seguinte.
 *
 * O dia 10 inteiro ainda está no prazo — daí a comparação ser com o fim do dia,
 * e não com a meia-noite dele. Com `>=` na data crua, quem abrisse a tela na
 * manhã do dia 10 já se veria em atraso no último dia que tinha para enviar.
 */
export function isNfLate(key: NfMonthKey, hoje: Date = new Date()): boolean {
  const prazo = nfDueDate(key);
  const fimDoPrazo = new Date(
    prazo.getFullYear(), prazo.getMonth(), prazo.getDate(), 23, 59, 59, 999,
  );
  return hoje > fimDoPrazo;
}

/**
 * Prazo dos documentos mensais que NÃO são nota fiscal — hoje, o comprovante
 * de pagamento: dia 10 da própria competência. O comprovante de agosto vence
 * em 10/08.
 */
export function monthlyDocDueDate(key: NfMonthKey): Date {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  // `month` é 1-based; menos 1 dá o índice da própria competência.
  return new Date(year, month - 1, 10);
}

/** Atrasado a partir do dia 10 da competência — antes disso está no prazo. */
export function isMonthlyDocLate(key: NfMonthKey, hoje: Date = new Date()): boolean {
  return hoje >= monthlyDocDueDate(key);
}

/**
 * Primeira competência em que o comprovante de pagamento passa a ser cobrado.
 * Antes disso a empresa não registrava comprovante, então cobrar o passado só
 * encheria a tela de pendência que ninguém vai resolver.
 */
export const COMPROVANTE_FIRST_KEY: NfMonthKey = '2026-08';

/** Competência no formato 'yyyy-MM' ordena igual a texto, daí a comparação direta. */
export function isComprovanteRequired(key: NfMonthKey): boolean {
  return key >= COMPROVANTE_FIRST_KEY;
}

/**
 * Meses em que o comprovante de pagamento é esperado: de agosto/2026 (quando a
 * empresa passou a registrar) até o mês corrente. Mais recente primeiro, igual
 * a nfMonthsSince.
 *
 * Diferente da nota fiscal, NÃO volta até a entrada da pessoa: comprovante de
 * competência antiga não existe e listar isso só encheria a tela de pendência
 * que ninguém vai resolver. A entrada só é usada para não cobrar comprovante de
 * mês anterior à chegada de quem entrou depois de agosto.
 */
export function comprovanteMonths(entradaIso?: string | null, hoje: Date = new Date()): NfMonth[] {
  const cursor = new Date(
    Number(COMPROVANTE_FIRST_KEY.slice(0, 4)),
    Number(COMPROVANTE_FIRST_KEY.slice(5, 7)) - 1,
    1,
    12,
  );
  const limit = new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12);
  const entrada = entradaIso ? entradaIso.slice(0, 7) : null;

  const out: NfMonth[] = [];
  while (cursor <= limit) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    if (!entrada || key >= entrada) {
      out.push({ key, date: new Date(cursor) });
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return out.reverse(); // mais recente primeiro
}
