// For tables not yet present in generated Database types; callers supply each
// table's row shape explicitly, while database errors remain unknown.
export interface CustomQueryResult<T> {
  data: T | null;
  error: unknown;
  count?: number | null;
}

interface CustomQuery<Row, Insert = Partial<Row>, Update = Partial<Row>>
  extends PromiseLike<CustomQueryResult<Row[]>> {
  select(columns?: string, options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }): CustomQuery<Row, Insert, Update>;
  eq(column: string, value: unknown): CustomQuery<Row, Insert, Update>;
  or(filters: string): CustomQuery<Row, Insert, Update>;
  neq(column: string, value: unknown): CustomQuery<Row, Insert, Update>;
  gte(column: string, value: unknown): CustomQuery<Row, Insert, Update>;
  lte(column: string, value: unknown): CustomQuery<Row, Insert, Update>;
  in(column: string, values: readonly unknown[]): CustomQuery<Row, Insert, Update>;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): CustomQuery<Row, Insert, Update>;
  range(from: number, to: number): CustomQuery<Row, Insert, Update>;
  limit(count: number): CustomQuery<Row, Insert, Update>;
  maybeSingle(): PromiseLike<CustomQueryResult<Row>>;
  single(): PromiseLike<CustomQueryResult<Row>>;
  insert(values: Insert | readonly Insert[]): CustomQuery<Row, Insert, Update>;
  update(values: Update): CustomQuery<Row, Insert, Update>;
  upsert(values: Insert | readonly Insert[], options?: { onConflict?: string }): CustomQuery<Row, Insert, Update>;
  delete(): CustomQuery<Row, Insert, Update>;
}

export interface CustomTableClient {
  from<Row = unknown, Insert = Partial<Row>, Update = Partial<Row>>(
    table: string,
  ): CustomQuery<Row, Insert, Update>;
}
