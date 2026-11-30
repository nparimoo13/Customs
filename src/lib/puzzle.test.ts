import { describe, expect, it, vi } from "vitest";
import { loadPuzzle, resolveDateKey, selectPuzzle, shareTitle, type MonthLoaders } from "./puzzle";
import { addDays } from "./date";
import type { Puzzle } from "./types";

const make = (id: number, date: string): Puzzle => ({
  id,
  date,
  categoryA: { label: "A", emoji: "🅰️" },
  categoryB: { label: "B", emoji: "🅱️" },
  packages: [],
});

const SET = [make(1, "2026-01-01"), make(2, "2026-01-02"), make(3, "2026-01-03")];

const MONTH_FILES = import.meta.glob<Puzzle[]>("../puzzles/*.json", { import: "default", eager: true });
const ALL_PUZZLES = Object.values(MONTH_FILES)
  .flat()
  .sort((a, b) => a.date.localeCompare(b.date));

describe("selectPuzzle", () => {
  it("returns the exact puzzle for its date", () => {
    expect(selectPuzzle("2026-01-02", SET).id).toBe(2);
  });

  it("falls back by cycling through puzzles after the last date", () => {
    const p4 = selectPuzzle("2026-01-04", SET);
    expect(p4.categoryA).toEqual(SET[0].categoryA);
    expect(p4.id).toBe(4);
    expect(p4.date).toBe("2026-01-04");
    expect(selectPuzzle("2026-01-05", SET).id).toBe(5);
    // Day 8 → offset 7 → index 1
    expect(selectPuzzle("2026-01-08", SET)).toMatchObject({ id: 8, date: "2026-01-08" });
  });

  it("cycles with the right source puzzle", () => {
    const sources = ["2026-01-04", "2026-01-05", "2026-01-06", "2026-01-07"].map(
      (d) => SET.findIndex((p) => p.categoryA === selectPuzzle(d, SET).categoryA),
    );
    expect(sources).toEqual([0, 1, 2, 0]);
  });

  it("handles dates before the first puzzle without crashing", () => {
    const p = selectPuzzle("2025-12-31", SET);
    expect(p.date).toBe("2025-12-31");
    expect(p.id).toBeGreaterThanOrEqual(1);
  });

  it("works with unsorted input", () => {
    const shuffled = [SET[2], SET[0], SET[1]];
    expect(selectPuzzle("2026-01-04", shuffled).id).toBe(4);
  });

  it("crosses a DST boundary without skipping a day", () => {
    const set = [make(1, "2026-03-07")];
    expect(selectPuzzle("2026-03-09", set).id).toBe(3);
    expect(selectPuzzle("2026-11-02", set).id).toBe(241);
  });

  it("never returns an empty puzzle for any day in the next two years", () => {
    const start = ALL_PUZZLES[0].date;
    for (let i = 0; i < 730; i++) {
      expect(selectPuzzle(addDays(start, i), ALL_PUZZLES).packages).toHaveLength(7);
    }
  });
});

describe("loadPuzzle", () => {
  const months = (): MonthLoaders => ({
    "../puzzles/2026-01.json": vi.fn(async () => SET),
    "../puzzles/2026-02.json": vi.fn(async () => [make(32, "2026-02-01")]),
  });

  it("only loads the month that contains the date", async () => {
    const m = months();
    expect((await loadPuzzle("2026-01-02", m)).id).toBe(2);
    expect(m["../puzzles/2026-01.json"]).toHaveBeenCalledOnce();
    expect(m["../puzzles/2026-02.json"]).not.toHaveBeenCalled();
  });

  it("falls back across all months when a day has no puzzle", async () => {
    const p = await loadPuzzle("2026-03-01", months());
    expect(p.date).toBe("2026-03-01");
    expect(p.id).toBe(60);
  });

  it("falls back when the month file exists but is missing that day", async () => {
    const m = months();
    const p = await loadPuzzle("2026-01-20", m);
    expect(p).toMatchObject({ id: 20, date: "2026-01-20" });
    expect(m["../puzzles/2026-02.json"]).toHaveBeenCalled();
  });

  it("propagates a failed chunk download so the app can show an error", async () => {
    const broken: MonthLoaders = { "../puzzles/2026-01.json": () => Promise.reject(new Error("offline")) };
    await expect(loadPuzzle("2026-01-02", broken)).rejects.toThrow("offline");
  });

  it("rejects when there are no puzzles at all", async () => {
    await expect(loadPuzzle("2026-01-02", {})).rejects.toThrow("No puzzles available");
  });

  it("loads the real puzzle for every scheduled day", async () => {
    for (const p of ALL_PUZZLES) {
      expect((await loadPuzzle(p.date)).id).toBe(p.id);
    }
  });
});

describe("resolveDateKey", () => {
  const now = new Date("2026-11-25T07:30:00Z"); // 11:30 PM Nov 24 in California

  it("uses the Pacific date, not the player's local date", () => {
    expect(resolveDateKey("", false, now)).toBe("2026-11-24");
    expect(resolveDateKey("", false, new Date("2026-11-25T08:00:00Z"))).toBe("2026-11-25");
  });

  it("ignores ?date= without a value and other parameters", () => {
    expect(resolveDateKey("?date=", true, now)).toBe("2026-11-24");
    expect(resolveDateKey("?utm_source=x", true, now)).toBe("2026-11-24");
    expect(resolveDateKey("?utm_source=x&date=2027-01-02", true, now)).toBe("2027-01-02");
  });

  it("honours ?date= only in dev", () => {
    expect(resolveDateKey("?date=2026-12-01", true, now)).toBe("2026-12-01");
    expect(resolveDateKey("?date=2026-12-01", false, now)).toBe("2026-11-24");
  });

  it("ignores invalid ?date= values", () => {
    expect(resolveDateKey("?date=2026-02-30", true, now)).toBe("2026-11-24");
    expect(resolveDateKey("?date=tomorrow", true, now)).toBe("2026-11-24");
  });
});

describe("shareTitle", () => {
  it("prefers the short title and falls back to 'A vs B'", () => {
    expect(shareTitle({ ...make(1, "2026-01-01"), shortTitle: "Short" })).toBe("Short");
    expect(shareTitle(make(1, "2026-01-01"))).toBe("A vs B");
  });
});

describe("puzzle content", () => {
  it("keeps every puzzle in the month file named after its date", () => {
    for (const [path, puzzles] of Object.entries(MONTH_FILES)) {
      for (const p of puzzles) expect(path, `puzzle ${p.id}`).toContain(`${p.date.slice(0, 7)}.json`);
    }
  });

  it("has unique ids and dates, and exactly 7 packages each", () => {
    expect(new Set(ALL_PUZZLES.map((p) => p.id)).size).toBe(ALL_PUZZLES.length);
    expect(new Set(ALL_PUZZLES.map((p) => p.date)).size).toBe(ALL_PUZZLES.length);
    for (const p of ALL_PUZZLES) {
      expect(p.packages, `puzzle ${p.id}`).toHaveLength(7);
      for (const pkg of p.packages) {
        expect(["A", "B", "NEITHER"]).toContain(pkg.answer);
        expect(pkg.reveal.length).toBeGreaterThan(0);
      }
    }
  });

  it("schedules one puzzle per day with consecutive numbers", () => {
    ALL_PUZZLES.forEach((p, i) => {
      if (i === 0) return;
      expect(p.date, `puzzle ${p.id}`).toBe(addDays(ALL_PUZZLES[i - 1].date, 1));
      expect(p.id, p.date).toBe(ALL_PUZZLES[i - 1].id + 1);
    });
  });

  it("gives every generated puzzle at least 2 Neither items and a review flag", () => {
    for (const p of ALL_PUZZLES.filter((p) => p.id !== 1)) {
      expect(p.packages.filter((k) => k.answer === "NEITHER").length, `puzzle ${p.id}`).toBeGreaterThanOrEqual(2);
      expect(p.needsReview, `puzzle ${p.id}`).toBe(true);
    }
  });
});
