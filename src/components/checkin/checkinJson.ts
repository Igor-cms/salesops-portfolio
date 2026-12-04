export type CheckinJsonRecord = Record<string, unknown>;

export function isCheckinJsonRecord(value: unknown): value is CheckinJsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseCheckinJsonRecords(value: unknown): CheckinJsonRecord[] {
  let parsed: unknown = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed.filter(isCheckinJsonRecord) : [];
}

export function checkinString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
