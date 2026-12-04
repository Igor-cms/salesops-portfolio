/**
 * Safely parse a database TEXT field that stores JSON array data.
 * Supabase returns TEXT columns as strings, not parsed JSON.
 * This handles: actual arrays (already parsed), JSON strings, nulls, and invalid data.
 */
export function parseJsonField<T = unknown>(val: unknown): T[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}
