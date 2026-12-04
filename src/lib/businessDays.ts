// Dias úteis com feriados configuráveis (company_holidays).
// Todas as funções trabalham com datas locais no formato 'YYYY-MM-DD' para
// evitar surpresas de timezone — a reunião acontece no fuso do time.

export type ISODate = string; // 'YYYY-MM-DD'

export function toISODate(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isBusinessDay(iso: ISODate, holidays: Set<ISODate>): boolean {
  const dow = fromISODate(iso).getDay();
  return dow !== 0 && dow !== 6 && !holidays.has(iso);
}

function addDays(iso: ISODate, days: number): ISODate {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

// Lista de dias úteis no intervalo [start, end] (inclusivo).
export function businessDaysBetween(
  start: ISODate,
  end: ISODate,
  holidays: Set<ISODate>,
): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (isBusinessDay(d, holidays)) out.push(d);
  }
  return out;
}

// Semana útil (segunda a sexta) que contém a data.
export function businessWeekOf(iso: ISODate): { start: ISODate; end: ISODate } {
  const d = fromISODate(iso);
  const dow = d.getDay(); // 0=dom
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addDays(iso, mondayOffset);
  return { start: monday, end: addDays(monday, 4) };
}

export function monthRangeOf(iso: ISODate): { start: ISODate; end: ISODate } {
  const d = fromISODate(iso);
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { start: toISODate(start), end: toISODate(end) };
}

// Últimos N dias úteis FECHADOS antes da data (não inclui a própria data).
export function lastNBusinessDays(
  iso: ISODate,
  n: number,
  holidays: Set<ISODate>,
): ISODate[] {
  const out: ISODate[] = [];
  let d = addDays(iso, -1);
  let guard = 0;
  while (out.length < n && guard < 60) {
    if (isBusinessDay(d, holidays)) out.push(d);
    d = addDays(d, -1);
    guard++;
  }
  return out.reverse();
}

/**
 * N-ésimo dia útil do mês da data informada.
 *
 * `holidays` é opcional aqui: a janela de confirmação da comissão conta só
 * sábado e domingo, porque um feriado no meio adiantaria o fechamento em um
 * dia e a janela tem folga de sobra. Quem quiser o calendário completo passa o
 * conjunto de company_holidays.
 */
export function nthBusinessDayOfMonth(
  iso: ISODate,
  n: number,
  holidays: Set<ISODate> = new Set(),
): ISODate {
  const { start, end } = monthRangeOf(iso);
  const uteis = businessDaysBetween(start, end, holidays);
  return uteis[Math.min(n, uteis.length) - 1];
}

/**
 * A janela de confirmação da comissão do mês anterior: do dia 1 até o 5º dia
 * útil, inclusive. Fora dela o modal não aparece, mesmo sem resposta — a
 * cobrança vira assunto do gestor, não um popup eterno.
 */
export function isWithinCommissionWindow(today: Date = new Date()): boolean {
  const hoje = toISODate(today);
  return hoje <= nthBusinessDayOfMonth(hoje, 5);
}
