// Ciclo fiscal por cliente. Alguns clientes fecham o "mês" num dia diferente do
// calendário (ex.: Harbor fecha no dia 20 e começa no dia 21). Quando o cliente
// tem cycleDay, o "mês M" selecionado = janela que FECHA no dia (cycleDay-1) de
// M, ou seja [dia cycleDay de M-1 .. dia (cycleDay-1) de M]. Sem cycleDay = mês
// de calendário normal.
import { startOfMonth, endOfMonth, subMonths, addMonths, endOfDay } from 'date-fns';

function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// clientId -> dia de início do ciclo (o fechamento é no dia anterior).
// Vazio = todo mundo em mês de calendário. Harbor usava 21→20 até jun/2026;
// desde então segue o mês normal como as demais contas (decisão do Demo Person).
// Para reativar um ciclo: '<client_id>': <dia de início>.
export const CLIENT_CYCLE_CONFIG: Record<string, number> = {};

export function clientHasCycle(clientId: string): boolean {
  return CLIENT_CYCLE_CONFIG[clientId] != null;
}

export const hasAnyClientCycle = Object.keys(CLIENT_CYCLE_CONFIG).length > 0;

// Período fiscal do cliente para o mês de calendário de `monthAnchor`.
// Convenção "fecha no dia 20": mês M = [dia cycleDay de M-1 .. dia (cycleDay-1)
// de M, fim do dia]. Sem ciclo = [1º de M .. último de M].
export function getClientFiscalPeriod(clientId: string, monthAnchor: Date): { start: Date; end: Date } {
  const cycleDay = CLIENT_CYCLE_CONFIG[clientId];
  const m = startOfMonth(monthAnchor);
  if (cycleDay == null) {
    return { start: m, end: endOfMonth(m) };
  }
  const prev = subMonths(m, 1);
  const start = new Date(prev.getFullYear(), prev.getMonth(), cycleDay, 0, 0, 0, 0);
  const end = endOfDay(new Date(m.getFullYear(), m.getMonth(), cycleDay - 1));
  return { start, end };
}

// Ciclo fiscal que CONTÉM a data de referência (não ancorado num mês escolhido) —
// usado em telas que mostram o período "atual" (Check-Out Semanal, Dashboard).
// Ex.: Harbor (21) em 22/06 → 21/06 a 20/07; em 20/06 → 21/05 a 20/06. Retorna
// datas-only (yyyy-MM-dd). Sem ciclo = mês de calendário da data.
export function getClientCycleIso(clientId: string, refIso: string): { start: string; end: string } {
  const ref = new Date(`${refIso}T12:00:00`);
  const cycleDay = CLIENT_CYCLE_CONFIG[clientId];
  if (cycleDay == null) {
    return { start: isoDate(startOfMonth(ref)), end: isoDate(endOfMonth(ref)) };
  }
  let start: Date;
  let end: Date;
  if (ref.getDate() >= cycleDay) {
    start = new Date(ref.getFullYear(), ref.getMonth(), cycleDay);
    const nm = addMonths(start, 1);
    end = new Date(nm.getFullYear(), nm.getMonth(), cycleDay - 1);
  } else {
    const prev = subMonths(ref, 1);
    start = new Date(prev.getFullYear(), prev.getMonth(), cycleDay);
    end = new Date(ref.getFullYear(), ref.getMonth(), cycleDay - 1);
  }
  return { start: isoDate(start), end: isoDate(end) };
}
