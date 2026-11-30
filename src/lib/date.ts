const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Every player gets the same puzzle; the day rolls over at midnight in this zone (PST/PDT). */
export const GAME_TIME_ZONE = "America/Los_Angeles";

const formatters = new Map<string, Intl.DateTimeFormat>();
function zoneParts(d: Date, timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  const parts = f.formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute"), s: get("second") };
}

/** YYYY-MM-DD for the calendar day it currently is in `timeZone` (Pacific time by default). */
export function dateKeyInZone(d: Date = new Date(), timeZone: string = GAME_TIME_ZONE): string {
  const p = zoneParts(d, timeZone);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** How far `timeZone`'s wall clock is ahead of UTC at instant `t`, in ms (e.g. -8h for PST). */
function zoneOffsetMs(t: number, timeZone: string): number {
  const p = zoneParts(new Date(t), timeZone);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(t / 1000) * 1000;
}

/** Milliseconds until the next midnight in `timeZone`, correct across DST changes. */
export function msUntilNextMidnight(now: Date = new Date(), timeZone: string = GAME_TIME_ZONE): number {
  const tomorrow = addDays(dateKeyInZone(now, timeZone), 1);
  const [y, m, d] = tomorrow.split("-").map(Number);
  const wallMidnight = Date.UTC(y, m - 1, d);
  let instant = wallMidnight - zoneOffsetMs(now.getTime(), timeZone);
  instant = wallMidnight - zoneOffsetMs(instant, timeZone);
  return instant - now.getTime();
}

export function isValidDateKey(key: string): boolean {
  const match = DATE_RE.exec(key);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Whole days since 1970-01-01 for a date key. Uses UTC math so DST can't skew it. */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function daysBetween(fromKey: string, toKey: string): number {
  return dayNumber(toKey) - dayNumber(fromKey);
}

export function addDays(key: string, days: number): string {
  const dt = new Date((dayNumber(key) + days) * MS_PER_DAY);
  return dt.toISOString().slice(0, 10);
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}
