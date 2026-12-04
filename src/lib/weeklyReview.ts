// Matemática do Check-out Semanal.
//
// Princípios (valem para todo o módulo):
//  - Dias úteis REAIS do calendário (feriados de company_holidays); nunca
//    divisões fixas como ÷4,43 ou ÷22.
//  - Esperado acumulado = meta do mês × (dias úteis decorridos ÷ totais).
//    Comparações são sempre acumulado vs. acumulado, não fatias semanais.
//  - Projeção de fechamento = realizado + ritmo recente × dias úteis
//    restantes. Ritmo = média dos últimos 10 dias úteis, com os últimos 5
//    pesando 2x.
//  - Semáforo semanal (limiares configuráveis em app_settings):
//    verde projeção ≥ 95% · amarelo 80–95% · vermelho < 80% OU necessário/dia
//    > 2x o ritmo recente.

import {
  businessDaysBetween,
  fromISODate,
  toISODate,
  type ISODate,
} from '@/lib/businessDays';
import type { StatusColor } from '@/lib/dailyMeetingStatus';

export interface SemaphoreThresholds {
  green: number; // 0.95
  yellow: number; // 0.80
  pace_factor: number; // 2
  pace_window_days: number; // 10
  pace_recent_days: number; // 5
  pace_recent_weight: number; // 2
}

export const DEFAULT_THRESHOLDS: SemaphoreThresholds = {
  green: 0.95,
  yellow: 0.8,
  pace_factor: 2,
  pace_window_days: 10,
  pace_recent_days: 5,
  pace_recent_weight: 2,
};

// ---------------------------------------------------------------------------
// Semanas do mês (úteis, seg–sex). "Semana fechada" = a que termina na última
// sexta ≤ data de referência.
// ---------------------------------------------------------------------------

export interface MonthWeek {
  index: number; // 1-based ("Semana 3 de maio")
  start: ISODate; // segunda (ou 1º dia útil do mês na primeira semana)
  end: ISODate; // sexta (ou último dia do mês na última semana)
  closed: boolean;
}

export function lastClosedFriday(ref: ISODate): ISODate {
  const d = fromISODate(ref);
  // sexta = 5; se hoje é sexta, a semana fecha HOJE (a reunião é na sexta).
  const diff = (d.getDay() - 5 + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toISODate(d);
}

export function weeksOfMonth(monthStart: ISODate, monthEnd: ISODate, ref: ISODate): MonthWeek[] {
  const weeks: MonthWeek[] = [];
  const first = fromISODate(monthStart);
  // recua até a segunda-feira da semana do dia 1
  const dow = first.getDay();
  first.setDate(first.getDate() - ((dow + 6) % 7));
  let index = 1;
  for (let cursor = new Date(first); toISODate(cursor) <= monthEnd; cursor.setDate(cursor.getDate() + 7)) {
    const monday = toISODate(cursor);
    const fridayDate = new Date(cursor);
    fridayDate.setDate(fridayDate.getDate() + 4);
    const friday = toISODate(fridayDate);
    const start = monday < monthStart ? monthStart : monday;
    const end = friday > monthEnd ? monthEnd : friday;
    if (start > end) continue;
    weeks.push({ index, start, end, closed: end <= ref });
    index++;
  }
  return weeks;
}

// ---------------------------------------------------------------------------
// Esperado, ritmo, projeção, necessário/dia
// ---------------------------------------------------------------------------

export function expectedAccumulated(
  monthTarget: number,
  elapsedBusinessDays: number,
  totalBusinessDays: number,
): number {
  if (totalBusinessDays <= 0) return 0;
  return monthTarget * (elapsedBusinessDays / totalBusinessDays);
}

// Ritmo diário recente: média ponderada dos últimos N dias úteis fechados
// (default 10), com os últimos `recentDays` (default 5) pesando `weight` (2x).
export function weightedRecentPace(
  perDay: Record<ISODate, number>,
  closedBusinessDays: ISODate[], // dias úteis já fechados, em ordem cronológica
  t: SemaphoreThresholds = DEFAULT_THRESHOLDS,
): number {
  const window = closedBusinessDays.slice(-t.pace_window_days);
  if (window.length === 0) return 0;
  const recentStart = Math.max(0, window.length - t.pace_recent_days);
  let weighted = 0;
  let weights = 0;
  window.forEach((day, i) => {
    const w = i >= recentStart ? t.pace_recent_weight : 1;
    weighted += (perDay[day] ?? 0) * w;
    weights += w;
  });
  return weights > 0 ? weighted / weights : 0;
}

export interface ProjectionResult {
  projection: number;
  projectionPct: number; // fração da meta (0–1+)
  neededPerDay: number;
  pace: number;
  remainingBusinessDays: number;
}

export function projectMonthClose(
  monthTarget: number,
  realized: number,
  perDay: Record<ISODate, number>,
  closedBusinessDays: ISODate[],
  remainingBusinessDays: number,
  t: SemaphoreThresholds = DEFAULT_THRESHOLDS,
): ProjectionResult {
  const pace = weightedRecentPace(perDay, closedBusinessDays, t);
  const projection = realized + pace * remainingBusinessDays;
  return {
    projection,
    projectionPct: monthTarget > 0 ? projection / monthTarget : 1,
    neededPerDay:
      remainingBusinessDays > 0 ? Math.max(0, monthTarget - realized) / remainingBusinessDays : 0,
    pace,
    remainingBusinessDays,
  };
}

export function weeklySemaphore(
  p: ProjectionResult,
  t: SemaphoreThresholds = DEFAULT_THRESHOLDS,
): StatusColor {
  if (p.pace > 0 && p.neededPerDay > t.pace_factor * p.pace) return 'red';
  if (p.projectionPct >= t.green) return 'green';
  if (p.projectionPct >= t.yellow) return 'yellow';
  return 'red';
}

// Acumulados por semana fechada (para tendência W1 → W2 → W3): para cada
// semana, realizado da semana vs. fatia esperada da semana.
export interface WeekSlice {
  week: MonthWeek;
  realized: number;
  expected: number;
}

export function weeklySlices(
  perDay: Record<ISODate, number>,
  weeks: MonthWeek[],
  monthTarget: number,
  totalBusinessDays: number,
  holidays: Set<ISODate>,
): WeekSlice[] {
  return weeks
    .filter((w) => w.closed)
    .map((w) => {
      const days = businessDaysBetween(w.start, w.end, holidays);
      const realized = days.reduce((acc, d) => acc + (perDay[d] ?? 0), 0);
      const expected =
        totalBusinessDays > 0 ? monthTarget * (days.length / totalBusinessDays) : 0;
      return { week: w, realized, expected };
    });
}
