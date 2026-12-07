// All "business" dates are Asia/Kuala_Lumpur (UTC+8, no DST). Never use
// toISOString().slice(0, 10) for "today": it is UTC and wrong before 8 am MYT.
const TZ = "Asia/Kuala_Lumpur";
const DAY_MS = 86_400_000;

// en-CA formats as YYYY-MM-DD.
const dateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const hmFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function dateOf(d: Date): string {
  return dateFmt.format(d);
}

export function today(now: Date = new Date()): string {
  return dateOf(now);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function nowHM(now: Date = new Date()): string {
  return hmFmt.format(now);
}

// Parse YYYY-MM-DD as a UTC midnight instant so day arithmetic is DST-free.
const toUtc = (date: string): number => Date.parse(`${date}T00:00:00Z`);

export function addDays(date: string, n: number): string {
  return new Date(toUtc(date) + n * DAY_MS).toISOString().slice(0, 10);
}

export function yesterday(now: Date = new Date()): string {
  return addDays(today(now), -1);
}

// Whole days from `from` to `to` (positive when `to` is later).
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function isDate(s: string): boolean {
  return DATE_RE.test(s) && !Number.isNaN(toUtc(s));
}

// Dates in the 7-day window ending on `date` (inclusive), for "this week" stats.
export function weekStart(date: string): string {
  return addDays(date, -6);
}
