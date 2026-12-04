import { startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, isBefore, isEqual, eachDayOfInterval, isWeekend, format } from 'date-fns';

/**
 * Calculate business days (Monday-Friday) in a date range.
 *
 * When `holidays` is provided (a Set of 'yyyy-MM-dd' strings, e.g. the
 * "Datas de Pausa"), business days that fall on one of those dates are
 * NOT counted. Holidays on weekends are already excluded by the weekday
 * check, so they have no effect.
 */
export function getBusinessDaysInRange(start: Date, end: Date, holidays?: Set<string>): number {
  if (isBefore(end, start)) return 0;

  let count = 0;
  let current = new Date(start);
  while (isBefore(current, end) || isEqual(current, end)) {
    const dayOfWeek = current.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      if (!holidays || !holidays.has(format(current, 'yyyy-MM-dd'))) {
        count++;
      }
    }
    current = addDays(current, 1);
  }
  return count;
}

/**
 * Calculate business days in a week, constrained to month boundaries
 */
export function getBusinessDaysInWeekConstrained(
  weekStartDate: Date,
  weekEndDate: Date,
  monthStartDate: Date,
  monthEndDate: Date
): number {
  const effectiveStart = isBefore(weekStartDate, monthStartDate) ? monthStartDate : weekStartDate;
  const effectiveEnd = isBefore(monthEndDate, weekEndDate) ? monthEndDate : weekEndDate;
  
  if (isBefore(effectiveEnd, effectiveStart)) return 0;
  
  return getBusinessDaysInRange(effectiveStart, effectiveEnd);
}

/**
 * Calculate which week number of the month a date falls into (1-indexed)
 */
export function getWeekNumberInMonth(date: Date, monthStartDate: Date): number {
  const firstDayOfMonth = startOfMonth(monthStartDate);
  const firstWeekStart = startOfWeek(firstDayOfMonth, { weekStartsOn: 0 });
  const currentWeekStartDate = startOfWeek(date, { weekStartsOn: 0 });
  
  // Normalize to avoid timezone issues
  const firstWeekStartNormalized = new Date(
    firstWeekStart.getFullYear(),
    firstWeekStart.getMonth(),
    firstWeekStart.getDate()
  );
  const currentWeekStartNormalized = new Date(
    currentWeekStartDate.getFullYear(),
    currentWeekStartDate.getMonth(),
    currentWeekStartDate.getDate()
  );
  
  const diffInDays = Math.round(
    (currentWeekStartNormalized.getTime() - firstWeekStartNormalized.getTime()) / (1000 * 60 * 60 * 24)
  );
  
  return Math.floor(diffInDays / 7) + 1;
}

/**
 * Get weeks remaining in month (including current week)
 */
export function getWeeksRemainingInMonth(fromDate: Date, monthEndDate: Date): number {
  const monthStart = startOfMonth(fromDate);
  let count = 0;
  let current = startOfWeek(fromDate, { weekStartsOn: 0 });
  const lastDayOfMonth = monthEndDate;
  
  while (isBefore(current, lastDayOfMonth) || isEqual(current, lastDayOfMonth)) {
    const weekEnd = endOfWeek(current, { weekStartsOn: 0 });
    const effectiveEnd = isBefore(lastDayOfMonth, weekEnd) ? lastDayOfMonth : weekEnd;
    const effectiveStart = isBefore(current, monthStart) ? monthStart : current;
    
    const businessDays = getBusinessDaysInRange(effectiveStart, effectiveEnd);
    if (businessDays > 0) {
      count++;
    }
    current = addDays(current, 7);
  }
  return Math.max(1, count);
}

/**
 * Calculate weekly targets based on business days in each week of a month
 */
export function calculateWeeklyTargetsWithBusinessDays(
  monthlyRevenueTarget: number,
  year: number,
  month: number
): { weeklyTargets: Array<{
  week_number: number;
  revenue_target: number;
  business_days: number;
}>, businessDaysInMonth: number } {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const businessDaysInMonth = getBusinessDaysInRange(monthStart, monthEnd);

  const weeklyTargets: Array<{
    week_number: number;
    revenue_target: number;
    business_days: number;
  }> = [];

  let currentWeekStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  let weekNumber = 1;

  while (isBefore(currentWeekStart, monthEnd) || isEqual(currentWeekStart, monthEnd)) {
    const weekEnd = endOfWeek(currentWeekStart, { weekStartsOn: 0 });

    // Constrain week to month boundaries
    const effectiveStart = isBefore(currentWeekStart, monthStart) ? monthStart : currentWeekStart;
    const effectiveEnd = isBefore(monthEnd, weekEnd) ? monthEnd : weekEnd;

    const businessDaysInWeek = getBusinessDaysInRange(effectiveStart, effectiveEnd);

    if (businessDaysInWeek > 0) {
      const revenuePerDay = businessDaysInMonth > 0 ? monthlyRevenueTarget / businessDaysInMonth : 0;

      weeklyTargets.push({
        week_number: weekNumber,
        revenue_target: Math.round(revenuePerDay * businessDaysInWeek * 100) / 100,
        business_days: businessDaysInWeek,
      });
    }

    currentWeekStart = addDays(currentWeekStart, 7);
    weekNumber++;
  }

  return { weeklyTargets, businessDaysInMonth };
}

/**
 * Calculate dynamic weekly target with floor protection
 * Floor means the target never goes below the base proportional value
 */
export function calculateDynamicWeeklyTarget(
  monthlyTarget: number,
  monthlyActual: number,
  weeksRemaining: number,
  weeklyBaseTarget: number
): number {
  if (monthlyActual >= monthlyTarget) return weeklyBaseTarget;
  const remaining = monthlyTarget - monthlyActual;
  const dynamicTarget = remaining / Math.max(1, weeksRemaining);
  return Math.max(weeklyBaseTarget, dynamicTarget);
}

/**
 * Calculate dynamic daily target with floor protection
 */
export function calculateDynamicDailyTarget(
  weeklyTarget: number,
  weeklyActual: number,
  businessDaysRemainingInWeek: number,
  dailyBaseTarget: number
): number {
  if (weeklyActual >= weeklyTarget || businessDaysRemainingInWeek <= 0) {
    return dailyBaseTarget;
  }
  const remaining = weeklyTarget - weeklyActual;
  const dynamicTarget = remaining / businessDaysRemainingInWeek;
  return Math.max(dailyBaseTarget, dynamicTarget);
}
