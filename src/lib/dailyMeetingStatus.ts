// Semáforo e formatação da tela de reunião diária.
//
// O status é calculado pelo RITMO (esperado até o dia), não só pelo absoluto.
// Regras conforme o rito definido pelo time:
//
// SDR (base: média das últimas 3 entregas e ritmo da semana):
//   Verde:    média ≥ 90% da meta diária E semana no ritmo
//   Amarelo:  média entre 70% e 90% OU semana abaixo do ritmo
//   Vermelho: média < 70% OU 2+ dias seguidos sem bater OU semana
//             matematicamente improvável
//
// AE (base: esperado até hoje na semana e no mês):
//   Verde:    semana ≥ 95% do esperado E mês ≥ 95% do ritmo
//   Amarelo:  semana ou mês entre 75% e 95% do esperado
//   Vermelho: semana ou mês < 75% OU necessário/dia restante > 2x a média
//             diária histórica da pessoa

export type StatusColor = 'green' | 'yellow' | 'red';

export interface StatusResult {
  color: StatusColor;
  reason: string; // motivo em uma frase, exibido no selo
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

// R$ abreviado: R$ 142,3 mil · R$ 1,2 mi · R$ 980
export function formatBRLCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  }
  return `${sign}R$ ${abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

export function formatPct(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

// Valor COMPLETO na moeda da conta (sem abreviar), com 2 decimais.
// Ex.: formatMoney(12592.62, 'EUR') -> "€ 12.592,62".
export function formatMoney(value: number, currency = 'BRL'): string {
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0);
  } catch {
    // Moeda inválida/desconhecida: cai num formato numérico com o código.
    return `${currency} ${(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

// ---------------------------------------------------------------------------
// SDR
// ---------------------------------------------------------------------------

export interface SdrStatusInput {
  // média dos últimos 3 dias úteis fechados como fração da meta diária (0–1+)
  avgOfLast3Pct: number | null; // null = sem histórico
  // dias seguidos (mais recentes) sem bater a meta
  consecutiveMisses: number;
  // semana: realizado acumulado vs esperado até hoje
  weekRealized: number;
  weekExpectedToDate: number;
  weekTarget: number;
  // melhor dia já entregue (para o teste de improvável)
  bestDailyDelivery: number;
  remainingBusinessDaysInWeek: number; // incluindo hoje
}

export function sdrStatus(input: SdrStatusInput): StatusResult {
  const {
    avgOfLast3Pct,
    consecutiveMisses,
    weekRealized,
    weekExpectedToDate,
    weekTarget,
    bestDailyDelivery,
    remainingBusinessDaysInWeek,
  } = input;

  const weekOnPace =
    weekExpectedToDate <= 0 || weekRealized >= weekExpectedToDate;

  // Improvável: nem repetindo o melhor dia em todos os dias restantes fecha a semana.
  const weekImpossible =
    weekTarget > 0 &&
    weekRealized + bestDailyDelivery * remainingBusinessDaysInWeek < weekTarget;

  if (consecutiveMisses >= 2) {
    return {
      color: 'red',
      reason: `${consecutiveMisses} dias seguidos abaixo da meta`,
    };
  }
  if (weekImpossible) {
    return { color: 'red', reason: 'Semana matematicamente fora de alcance' };
  }
  if (avgOfLast3Pct != null && avgOfLast3Pct < 0.7) {
    return {
      color: 'red',
      reason: `Média de ${formatPct(avgOfLast3Pct)} da meta nos últimos 3 dias`,
    };
  }
  if (avgOfLast3Pct != null && avgOfLast3Pct < 0.9) {
    return {
      color: 'yellow',
      reason: `Média de ${formatPct(avgOfLast3Pct)} da meta nos últimos 3 dias`,
    };
  }
  if (!weekOnPace) {
    return {
      color: 'yellow',
      reason: 'Semana abaixo do ritmo esperado',
    };
  }
  return { color: 'green', reason: 'No ritmo' };
}

// ---------------------------------------------------------------------------
// AE
// ---------------------------------------------------------------------------

export interface AeStatusInput {
  weekRealized: number;
  weekExpectedToDate: number;
  monthRealized: number;
  monthExpectedToDate: number;
  neededPerRemainingDay: number;
  historicalDailyAvg: number | null; // média diária histórica (mês corrente)
}

export function aeStatus(input: AeStatusInput): StatusResult {
  const {
    weekRealized,
    weekExpectedToDate,
    monthRealized,
    monthExpectedToDate,
    neededPerRemainingDay,
    historicalDailyAvg,
  } = input;

  const weekPct =
    weekExpectedToDate > 0 ? weekRealized / weekExpectedToDate : 1;
  const monthPct =
    monthExpectedToDate > 0 ? monthRealized / monthExpectedToDate : 1;
  const weekGap = weekExpectedToDate - weekRealized;

  const unreachablePace =
    historicalDailyAvg != null &&
    historicalDailyAvg > 0 &&
    neededPerRemainingDay > 2 * historicalDailyAvg;

  if (weekPct < 0.75 || monthPct < 0.75 || unreachablePace) {
    if (unreachablePace) {
      return {
        color: 'red',
        reason: `Necessário/dia (${formatBRLCompact(neededPerRemainingDay)}) supera 2x a média histórica`,
      };
    }
    const worst = Math.min(weekPct, monthPct);
    const scope = weekPct <= monthPct ? 'da semana' : 'do mês';
    return {
      color: 'red',
      reason: `${formatPct(worst)} do esperado ${scope} até hoje`,
    };
  }
  if (weekPct < 0.95 || monthPct < 0.95) {
    if (weekGap > 0) {
      return {
        color: 'yellow',
        reason: `${formatBRLCompact(weekGap)} abaixo do esperado até hoje`,
      };
    }
    return {
      color: 'yellow',
      reason: `${formatPct(Math.min(weekPct, monthPct))} do ritmo esperado do mês`,
    };
  }
  return { color: 'green', reason: 'No ritmo' };
}

// ---------------------------------------------------------------------------
// Developer
// ---------------------------------------------------------------------------
//
// O dev não tem meta de receita/reuniões; o acompanhamento diário é por
// TAREFAS (check-in: planeja; check-out: marca feita/não feita). O semáforo
// reflete a execução do dia segundo o modo da reunião:
//   Check-in:  verde = check-in feito · amarelo = aguardando check-in
//   Check-out: verde = todas as tarefas concluídas · vermelho = nenhuma
//              concluída (tendo tarefas) ou sem check-out · amarelo = parcial

export interface DeveloperStatusInput {
  mode: 'checkin' | 'checkout';
  checkedIn: boolean;
  checkedOut: boolean;
  doneCount: number;
  notDoneCount: number;
}

export function developerStatus(input: DeveloperStatusInput): StatusResult {
  const { mode, checkedIn, checkedOut, doneCount, notDoneCount } = input;
  const total = doneCount + notDoneCount;

  if (mode === 'checkin') {
    return checkedIn
      ? { color: 'green', reason: 'Check-in feito' }
      : { color: 'yellow', reason: 'Aguardando check-in' };
  }

  // mode === 'checkout'
  if (!checkedOut) {
    return checkedIn
      ? { color: 'yellow', reason: 'Check-out pendente' }
      : { color: 'red', reason: 'Sem check-in nem check-out hoje' };
  }
  if (total === 0) return { color: 'green', reason: 'Check-out feito' };
  if (notDoneCount === 0) {
    return { color: 'green', reason: `${doneCount}/${total} tarefas concluídas` };
  }
  if (doneCount === 0) {
    return { color: 'red', reason: `0/${total} tarefas concluídas` };
  }
  return { color: 'yellow', reason: `${doneCount}/${total} tarefas concluídas` };
}

// Ordenação da fila: vermelhos primeiro, depois amarelos, verdes por último.
export const STATUS_ORDER: Record<StatusColor, number> = {
  red: 0,
  yellow: 1,
  green: 2,
};
