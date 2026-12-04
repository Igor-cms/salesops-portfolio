export interface FinancialDatabaseError {
  message: string;
}

export interface FinancialDatabaseResult<T> {
  data: T | null;
  error: FinancialDatabaseError | null;
  count?: number | null;
}

export type FinancialFilterValue = string | number | boolean | null;

export interface FinancialDatabaseQuery<T> extends PromiseLike<FinancialDatabaseResult<T>> {
  select(columns?: string, options?: { count?: 'exact'; head?: boolean }): FinancialDatabaseQuery<T>;
  eq(column: string, value: FinancialFilterValue): FinancialDatabaseQuery<T>;
  in(column: string, values: readonly FinancialFilterValue[]): FinancialDatabaseQuery<T>;
  lte(column: string, value: FinancialFilterValue): FinancialDatabaseQuery<T>;
  order(column: string, options?: { ascending?: boolean }): FinancialDatabaseQuery<T>;
  insert(values: unknown): FinancialDatabaseQuery<unknown>;
  update(values: unknown): FinancialDatabaseQuery<unknown>;
  upsert(values: unknown, options?: { onConflict?: string }): FinancialDatabaseQuery<unknown>;
  delete(): FinancialDatabaseQuery<unknown>;
  maybeSingle(): FinancialDatabaseQuery<T extends (infer Row)[] ? Row | null : T | null>;
}

export interface FinancialDatabase {
  from<Row = unknown>(table: string): FinancialDatabaseQuery<Row[]>;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return String(error);
}
