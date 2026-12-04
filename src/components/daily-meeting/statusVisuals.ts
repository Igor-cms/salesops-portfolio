// Vocabulário visual do semáforo da reunião diária.
// Tons dessaturados para leitura confortável em compartilhamento de vídeo.

import type { StatusColor } from '@/lib/dailyMeetingStatus';

export const STATUS_BADGE: Record<StatusColor, string> = {
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  yellow: 'bg-amber-100 text-amber-900 border-amber-300',
  red: 'bg-red-50 text-red-800 border-red-200',
};

export const STATUS_DOT: Record<StatusColor, string> = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  red: 'bg-red-500',
};

export const STATUS_LABEL: Record<StatusColor, string> = {
  green: 'No ritmo',
  yellow: 'Atenção',
  red: 'Crítico',
};

export function pctTone(ratio: number): string {
  if (ratio >= 0.95) return 'text-emerald-700';
  if (ratio >= 0.75) return 'text-amber-700';
  return 'text-red-700';
}

/**
 * Tom pelo % da meta, tolerando meta zerada.
 *
 * Sem meta não existe o que comparar, e o semáforo fica neutro. Dividir por
 * zero caía em ratio 0 e pintava de vermelho quem simplesmente não tinha meta
 * — a tela acusava uma falha inexistente.
 */
export function targetTone(realized: number, target: number): string {
  if (target <= 0) return 'text-muted-foreground';
  return pctTone(realized / target);
}
