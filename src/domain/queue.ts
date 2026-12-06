// Queue numbers reset every day in the shop's timezone (Bangkok), not the server's (Vercel = UTC).

export const SHOP_TZ = "Asia/Bangkok";

/** YYYY-MM-DD of `now` in the shop's timezone. */
export function shopDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Display order number from the day's sequence: 7 → "007". */
export function formatOrderNo(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1 || seq > 9999) throw new RangeError(`invalid queue seq: ${seq}`);
  return String(seq).padStart(3, "0");
}

/** Days between two YYYY-MM-DD dates (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export const MAX_LOOKBACK_DAYS = 30;

/** Vendor may view today or up to 30 days back; never the future. */
export function validateViewDate(date: string, today: string): { ok: true } | { ok: false; reason: "FORMAT" | "FUTURE" | "TOO_OLD" } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, reason: "FORMAT" };
  // Reject impossible dates like 2026-02-31 that Date.parse rolls over.
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return { ok: false, reason: "FORMAT" };
  const diff = daysBetween(date, today);
  if (diff < 0) return { ok: false, reason: "FUTURE" };
  if (diff > MAX_LOOKBACK_DAYS) return { ok: false, reason: "TOO_OLD" };
  return { ok: true };
}

/**
 * Estimated minutes until ready: average prep time of recent orders × (orders ahead + 1).
 * Returns null when there are fewer than 3 samples, so we never show an invented number.
 */
export function estimateWaitMinutes(recentPrepSeconds: number[], ordersAhead: number): number | null {
  const samples = recentPrepSeconds.filter((s) => Number.isFinite(s) && s > 0);
  if (samples.length < 3) return null;
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  const minutes = Math.ceil((avg * (Math.max(0, ordersAhead) + 1)) / 60);
  return Math.min(Math.max(minutes, 1), 120);
}

const THAI_SHORT_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Short Thai date for a shop day: "2026-12-04" → "4 ธ.ค." (fixed table, so it reads the same on every runtime). */
export function shortThaiDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  const month = m ? Number(m[2]) : 0;
  const day = m ? Number(m[3]) : 0;
  if (!m || month < 1 || month > 12 || day < 1 || day > 31) throw new RangeError(`invalid date: ${ymd}`);
  return `${day} ${THAI_SHORT_MONTHS[month - 1]}`;
}
