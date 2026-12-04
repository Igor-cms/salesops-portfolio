import { addDays, addMonths, addYears, isWeekend } from 'date-fns';

export type RecurrencePattern = 
  | 'daily_business'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'specific_day';

export const RECURRENCE_OPTIONS: { value: RecurrencePattern; label: string }[] = [
  { value: 'daily_business', label: 'Diariamente (Dias Úteis)' },
  { value: 'weekly', label: 'Semanalmente' },
  { value: 'biweekly', label: 'Quinzenalmente' },
  { value: 'monthly', label: 'Mensalmente' },
  { value: 'yearly', label: 'Anualmente' },
  { value: 'specific_day', label: 'Dia específico do mês' },
];

export function getRecurrenceLabel(pattern: string | null | undefined): string {
  if (!pattern) return '';
  const option = RECURRENCE_OPTIONS.find(o => o.value === pattern);
  return option?.label || pattern;
}

/**
 * Gets the next business day (Monday-Friday)
 */
function getNextBusinessDay(date: Date): Date {
  let next = date;
  while (isWeekend(next)) {
    next = addDays(next, 1);
  }
  return next;
}

/**
 * Gets the next occurrence of a specific day of month
 */
function getNextSpecificDay(fromDate: Date, dayOfMonth: number): Date {
  const currentDay = fromDate.getDate();
  const currentMonth = fromDate.getMonth();
  const currentYear = fromDate.getFullYear();
  
  // If the day hasn't passed this month, use this month
  if (currentDay < dayOfMonth) {
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const targetDay = Math.min(dayOfMonth, daysInMonth);
    return new Date(currentYear, currentMonth, targetDay);
  }
  
  // Otherwise, go to next month
  const nextMonth = currentMonth + 1;
  const nextYear = nextMonth > 11 ? currentYear + 1 : currentYear;
  const normalizedMonth = nextMonth % 12;
  const daysInNextMonth = new Date(nextYear, normalizedMonth + 1, 0).getDate();
  const targetDay = Math.min(dayOfMonth, daysInNextMonth);
  
  return new Date(nextYear, normalizedMonth, targetDay);
}

/**
 * Calculates the next due date based on the recurrence pattern
 */
export function calculateNextDueDate(
  currentDueDate: Date,
  pattern: RecurrencePattern,
  specificDay?: number | null
): Date {
  switch (pattern) {
    case 'daily_business':
      return getNextBusinessDay(addDays(currentDueDate, 1));
    case 'weekly':
      return addDays(currentDueDate, 7);
    case 'biweekly':
      return addDays(currentDueDate, 14);
    case 'monthly':
      return addMonths(currentDueDate, 1);
    case 'yearly':
      return addYears(currentDueDate, 1);
    case 'specific_day':
      return getNextSpecificDay(currentDueDate, specificDay || 1);
    default:
      return currentDueDate;
  }
}
