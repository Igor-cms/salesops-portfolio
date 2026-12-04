import { useMemo } from 'react';

export interface ReverseInput {
  revenueTarget: number;
  aov: number;
  /** ordered transitions A→B in funnel order, plus expected rate for each */
  transitions: Array<{
    from_stage_id: string;
    from_stage_name: string;
    to_stage_id: string;
    to_stage_name: string;
    expected_rate: number;
  }>;
  businessDays: number;
}

export interface ReverseStageVolume {
  stage_id: string;
  stage_name: string;
  volume: number;
  daily: number;
  weekly: number;
}

export interface ReverseResult {
  stages: ReverseStageVolume[];
  closings: number;
  feasible: boolean;
}

/**
 * Cálculo reverso: dado meta + AOV + taxas esperadas + dias úteis,
 * devolve volume necessário em cada estágio (do topo até o último).
 */
export function useReverseCalculation(input: ReverseInput): ReverseResult {
  return useMemo(() => {
    const { revenueTarget, aov, transitions, businessDays } = input;
    const closings = aov > 0 ? revenueTarget / aov : 0;

    if (transitions.length === 0 || closings === 0) {
      return { stages: [], closings, feasible: false };
    }

    // Volumes do final pro topo
    // Última transição leva ao último estágio (closings)
    const stagesReversed: ReverseStageVolume[] = [];
    const last = transitions[transitions.length - 1];
    stagesReversed.push({
      stage_id: last.to_stage_id,
      stage_name: last.to_stage_name,
      volume: closings,
      daily: businessDays > 0 ? closings / businessDays : 0,
      weekly: businessDays > 0 ? (closings / businessDays) * 5 : 0,
    });

    let currentVol = closings;
    let feasible = true;
    for (let i = transitions.length - 1; i >= 0; i--) {
      const t = transitions[i];
      if (t.expected_rate <= 0) {
        feasible = false;
        currentVol = Infinity;
      } else {
        currentVol = currentVol / t.expected_rate;
      }
      stagesReversed.push({
        stage_id: t.from_stage_id,
        stage_name: t.from_stage_name,
        volume: currentVol,
        daily: businessDays > 0 && Number.isFinite(currentVol) ? currentVol / businessDays : 0,
        weekly: businessDays > 0 && Number.isFinite(currentVol) ? (currentVol / businessDays) * 5 : 0,
      });
    }

    return {
      stages: stagesReversed.reverse(),
      closings,
      feasible,
    };
  }, [input]);
}

export function businessDaysBetween(start: Date, end: Date): number {
  let count = 0;
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setHours(0, 0, 0, 0);
  while (cur <= last) {
    const day = cur.getDay();
    if (day !== 0 && day !== 6) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}
