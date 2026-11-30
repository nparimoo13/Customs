import type { Puzzle } from "./types";
import { dateKeyInZone, dayNumber, isValidDateKey } from "./date";

export type MonthLoaders = Record<string, () => Promise<Puzzle[]>>;

/** One lazily loaded chunk per `src/puzzles/YYYY-MM.json`, so players only download the current month. */
const MONTHS: MonthLoaders = import.meta.glob<Puzzle[]>("../puzzles/*.json", { import: "default" });

function monthPath(dateKey: string): string {
  return `../puzzles/${dateKey.slice(0, 7)}.json`;
}

/**
 * Pick the puzzle for a date. Exact date match wins; otherwise cycle through
 * the existing puzzles by day number so there is never an empty screen.
 * Fallback puzzles take the requested date and a continuing puzzle number.
 */
export function selectPuzzle(dateKey: string, puzzles: Puzzle[]): Puzzle {
  if (puzzles.length === 0) throw new Error("No puzzles available");

  const exact = puzzles.find((p) => p.date === dateKey);
  if (exact) return exact;

  const sorted = [...puzzles].sort((a, b) => dayNumber(a.date) - dayNumber(b.date));
  const first = sorted[0];
  const offset = dayNumber(dateKey) - dayNumber(first.date);
  const index = ((offset % sorted.length) + sorted.length) % sorted.length;
  const source = sorted[index];

  return {
    ...source,
    id: Math.max(1, first.id + offset),
    date: dateKey,
  };
}

/** Load only the month containing `dateKey`; fall back to every month only if that day has no puzzle. */
export async function loadPuzzle(dateKey: string, months: MonthLoaders = MONTHS): Promise<Puzzle> {
  const month = months[monthPath(dateKey)];
  if (month) {
    const exact = (await month()).find((p) => p.date === dateKey);
    if (exact) return exact;
  }
  const all = (await Promise.all(Object.values(months).map((load) => load()))).flat();
  return selectPuzzle(dateKey, all);
}

/**
 * Today's puzzle date: the current Pacific-time calendar day, so everyone
 * rolls over together at 12:00 AM PT. `?date=YYYY-MM-DD` overrides it in dev only.
 */
export function resolveDateKey(search: string, isDev: boolean, now: Date = new Date()): string {
  if (isDev) {
    const override = new URLSearchParams(search).get("date");
    if (override && isValidDateKey(override)) return override;
  }
  return dateKeyInZone(now);
}

export function shareTitle(p: Puzzle): string {
  return p.shortTitle ?? `${p.categoryA.label} vs ${p.categoryB.label}`;
}
