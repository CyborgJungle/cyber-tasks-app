/** Date helpers shared by server and client. Dates are stored as local "YYYY-MM-DD" strings. */

const pad = (n: number) => String(n).padStart(2, "0");
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addDaysISO = (iso: string, n: number) => toISO(addDays(fromISO(iso), n));
export const isISODate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Whole days from a to b (b - a). */
export const daysBetween = (a: string, b: string) => Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 864e5);

/** Timeline values are stored as "start/end". */
export type Range = { start: string; end: string };
export function parseRange(v: unknown): Range | null {
  if (typeof v !== "string") return null;
  const [start, end] = v.split("/");
  if (!isISODate(start)) return null;
  const e = isISODate(end) ? end : start;
  return e < start ? { start: e, end: start } : { start, end: e };
}
export const formatRangeValue = (r: Range) => `${r.start}/${r.end}`;

/** The date that counts as a deadline for a date or timeline value (timeline: its end). */
export function deadlineOf(type: string, v: unknown): string | null {
  if (type === "date") return isISODate(v) ? v : null;
  if (type === "timeline") return parseRange(v)?.end ?? null;
  return null;
}

/** Monday of the week containing d. */
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** "Today" as YYYY-MM-DD in an IANA time zone (server-side scheduling). */
export function todayIn(timeZone?: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return parts; // en-CA formats as YYYY-MM-DD
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
