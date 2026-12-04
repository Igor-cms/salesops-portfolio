import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';

export interface PauseDate {
  pause_date: string; // yyyy-MM-dd
  reason: string | null;
}

export interface UsePauseDatesResult {
  /** All pause dates that fall within the requested range. */
  pauseDates: PauseDate[];
  /** Set of pause dates (yyyy-MM-dd) for O(1) lookups in business-day math. */
  pauseDateSet: Set<string>;
  isLoading: boolean;
}

/**
 * Loads the holiday / "Datas de Pausa" registered in `checkin_pause_dates`
 * within the given range. Same source of truth that hides the automatic
 * check-in, now reused to discount business days from goal calculations.
 *
 * Pass null dates to skip fetching (returns empty).
 */
export function usePauseDates(start: Date | null, end: Date | null): UsePauseDatesResult {
  const [pauseDates, setPauseDates] = useState<PauseDate[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const startStr = start ? format(start, 'yyyy-MM-dd') : null;
  const endStr = end ? format(end, 'yyyy-MM-dd') : null;

  useEffect(() => {
    if (!startStr || !endStr) {
      setPauseDates([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setIsLoading(true);
      const { data } = await supabase
        .from('checkin_pause_dates')
        .select('pause_date, reason')
        .gte('pause_date', startStr)
        .lte('pause_date', endStr)
        .order('pause_date', { ascending: true });
      if (cancelled) return;
      setPauseDates((data as PauseDate[]) || []);
      setIsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [startStr, endStr]);

  const pauseDateSet = useMemo(
    () => new Set(pauseDates.map((p) => p.pause_date)),
    [pauseDates]
  );

  return { pauseDates, pauseDateSet, isLoading };
}
