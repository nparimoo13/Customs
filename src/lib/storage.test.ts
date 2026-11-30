import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  applyResult,
  currentStreakOn,
  emptyStats,
  loadGame,
  loadSettings,
  loadStats,
  saveGame,
  saveSettings,
  saveStats,
  submitResult,
  winPercent,
} from "./storage";
import { answersScoring, makePuzzle } from "../test/fixtures";

const puzzle = makePuzzle();

describe("applyResult streaks", () => {
  it("starts a streak on the first win", () => {
    const s = applyResult(emptyStats(), "2026-11-24", 6);
    expect(s).toMatchObject({
      gamesPlayed: 1,
      wins: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastPlayedDate: "2026-11-24",
      lastWinDate: "2026-11-24",
    });
    expect(s.distribution).toEqual([0, 0, 0, 0, 0, 0, 1, 0]);
  });

  it("does not mutate the stats it was given", () => {
    const before = emptyStats();
    applyResult(before, "2026-11-24", 7);
    expect(before).toEqual(emptyStats());
  });

  it("extends the streak on consecutive winning days", () => {
    let s = emptyStats();
    s = applyResult(s, "2026-11-24", 5);
    s = applyResult(s, "2026-11-25", 7);
    s = applyResult(s, "2026-11-26", 6);
    expect(s.currentStreak).toBe(3);
    expect(s.maxStreak).toBe(3);
  });

  it("continues across month and year boundaries", () => {
    let s = applyResult(emptyStats(), "2026-11-30", 7);
    s = applyResult(s, "2026-12-01", 7);
    expect(s.currentStreak).toBe(2);
    s = applyResult(applyResult(emptyStats(), "2026-12-31", 7), "2027-01-01", 5);
    expect(s.currentStreak).toBe(2);
  });

  it("resets the streak to 1 after a missed day", () => {
    let s = emptyStats();
    s = applyResult(s, "2026-11-24", 7);
    s = applyResult(s, "2026-11-25", 7);
    s = applyResult(s, "2026-11-27", 7); // skipped the 26th
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(2);
  });

  it("resets the streak to 0 on a loss but keeps the max streak and last win", () => {
    let s = emptyStats();
    s = applyResult(s, "2026-11-24", 7);
    s = applyResult(s, "2026-11-25", 4);
    expect(s).toMatchObject({ currentStreak: 0, maxStreak: 1, wins: 1, gamesPlayed: 2, lastWinDate: "2026-11-24" });
    s = applyResult(s, "2026-11-26", 5);
    expect(s.currentStreak).toBe(1);
  });

  it("does not resume a streak broken by a loss", () => {
    let s = emptyStats();
    s = applyResult(s, "2026-11-24", 7);
    s = applyResult(s, "2026-11-25", 0);
    s = applyResult(s, "2026-11-26", 7);
    expect(s.currentStreak).toBe(1);
  });

  it("only raises the max streak when the current one passes it", () => {
    let s = emptyStats();
    for (const d of ["2026-11-01", "2026-11-02", "2026-11-03"]) s = applyResult(s, d, 7);
    s = applyResult(s, "2026-11-10", 7);
    expect(s).toMatchObject({ currentStreak: 1, maxStreak: 3 });
  });

  it("records every score 0–7 in the distribution", () => {
    let s = emptyStats();
    for (let score = 0; score <= 7; score++) s = applyResult(s, `2026-11-${String(score + 10)}`, score);
    expect(s.distribution).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(s.gamesPlayed).toBe(8);
    expect(s.wins).toBe(3);
  });

  it("ignores a second result for the same day", () => {
    const once = applyResult(emptyStats(), "2026-11-24", 7);
    expect(applyResult(once, "2026-11-24", 0)).toBe(once);
  });
});

describe("winPercent", () => {
  it("rounds to a whole percentage", () => {
    let s = emptyStats();
    s = applyResult(s, "2026-11-24", 7);
    s = applyResult(s, "2026-11-25", 1);
    s = applyResult(s, "2026-11-26", 5);
    expect(winPercent(s)).toBe(67);
  });

  it("is 0 before any games", () => {
    expect(winPercent(emptyStats())).toBe(0);
  });
});

describe("currentStreakOn", () => {
  const s = applyResult(applyResult(emptyStats(), "2026-11-24", 7), "2026-11-25", 7);

  it("shows the streak on the day of the win and the day after", () => {
    expect(currentStreakOn(s, "2026-11-25")).toBe(2);
    expect(currentStreakOn(s, "2026-11-26")).toBe(2);
  });

  it("shows 0 once a full day has been missed", () => {
    expect(currentStreakOn(s, "2026-11-27")).toBe(0);
  });

  it("shows 0 for a player who has never won", () => {
    expect(currentStreakOn(emptyStats(), "2026-11-25")).toBe(0);
    expect(currentStreakOn(applyResult(emptyStats(), "2026-11-25", 2), "2026-11-25")).toBe(0);
  });
});

describe("game state", () => {
  it("round-trips a saved game", () => {
    const game = { date: puzzle.date, puzzleId: puzzle.id, answers: ["A", null] as const, completed: false };
    saveGame({ ...game, answers: [...game.answers] });
    expect(loadGame(puzzle.date, puzzle.id)).toEqual({ ...game, answers: ["A", null] });
  });

  it("keeps games for different days apart", () => {
    saveGame({ date: "2026-12-05", puzzleId: 42, answers: ["A"], completed: false });
    saveGame({ date: "2026-12-06", puzzleId: 43, answers: ["B"], completed: true });
    expect(loadGame("2026-12-05", 42)?.answers).toEqual(["A"]);
    expect(loadGame("2026-12-06", 43)?.completed).toBe(true);
    expect(loadGame("2026-12-07", 44)).toBeNull();
  });

  it("discards a save made for a different puzzle on the same date", () => {
    saveGame({ date: puzzle.date, puzzleId: 7, answers: ["A"], completed: true });
    expect(loadGame(puzzle.date, puzzle.id)).toBeNull();
  });

  it("discards a malformed save", () => {
    localStorage.setItem(`customs:v1:game:${puzzle.date}`, JSON.stringify({ puzzleId: puzzle.id, answers: "AB" }));
    expect(loadGame(puzzle.date, puzzle.id)).toBeNull();
  });

  it("namespaces keys under customs:v1:", () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: [], completed: false });
    saveStats(emptyStats());
    saveSettings(DEFAULT_SETTINGS);
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys.sort()).toEqual(["customs:v1:game:2026-12-05", "customs:v1:settings", "customs:v1:stats"]);
  });
});

describe("stats persistence", () => {
  it("starts empty", () => {
    expect(loadStats()).toEqual(emptyStats());
  });

  it("round-trips saved stats", () => {
    const s = applyResult(emptyStats(), "2026-11-24", 6);
    saveStats(s);
    expect(loadStats()).toEqual(s);
  });

  it("fills in missing fields from older saves", () => {
    localStorage.setItem("customs:v1:stats", JSON.stringify({ gamesPlayed: 3, wins: 2 }));
    expect(loadStats()).toEqual({ ...emptyStats(), gamesPlayed: 3, wins: 2 });
  });

  it("replaces a distribution of the wrong shape", () => {
    localStorage.setItem("customs:v1:stats", JSON.stringify({ gamesPlayed: 1, distribution: [1, 2, 3] }));
    expect(loadStats().distribution).toEqual(Array(8).fill(0));
  });

  it("survives corrupt JSON", () => {
    localStorage.setItem("customs:v1:stats", "{not json");
    expect(loadStats()).toEqual(emptyStats());
  });
});

describe("submitResult", () => {
  it("locks the day and records the score", () => {
    const answers = answersScoring(6);
    const stats = submitResult(puzzle, puzzle.date, answers);
    expect(stats).toMatchObject({ gamesPlayed: 1, wins: 1, currentStreak: 1 });
    expect(stats.distribution[6]).toBe(1);
    expect(loadGame(puzzle.date, puzzle.id)).toEqual({ date: puzzle.date, puzzleId: puzzle.id, answers, completed: true });
    expect(loadStats()).toEqual(stats);
  });

  it("counts a day only once even if submitted twice", () => {
    submitResult(puzzle, puzzle.date, answersScoring(7));
    const again = submitResult(puzzle, puzzle.date, answersScoring(0));
    expect(again.gamesPlayed).toBe(1);
    expect(again.distribution[7]).toBe(1);
  });

  it("builds a streak over consecutive days", () => {
    submitResult(puzzle, "2026-12-05", answersScoring(7));
    const s = submitResult(makePuzzle({ id: 43, date: "2026-12-06" }), "2026-12-06", answersScoring(5));
    expect(s.currentStreak).toBe(2);
  });
});

describe("settings", () => {
  it("defaults to sound off, standard palette, briefing not yet seen", () => {
    expect(loadSettings()).toEqual({ sound: false, colorBlind: false, seenHowTo: false });
  });

  it("round-trips and merges with defaults", () => {
    saveSettings({ ...DEFAULT_SETTINGS, sound: true });
    expect(loadSettings()).toEqual({ sound: true, colorBlind: false, seenHowTo: false });
    localStorage.setItem("customs:v1:settings", JSON.stringify({ colorBlind: true }));
    expect(loadSettings()).toEqual({ sound: false, colorBlind: true, seenHowTo: false });
  });
});

describe("unavailable storage", () => {
  it("keeps working when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(() => submitResult(puzzle, puzzle.date, [])).not.toThrow();
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
    expect(loadStats()).toEqual(emptyStats());
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(loadGame(puzzle.date, puzzle.id)).toBeNull();
  });

  it("keeps working when there is no storage at all", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(submitResult(puzzle, puzzle.date, answersScoring(7)).gamesPlayed).toBe(1);
    expect(loadStats()).toEqual(emptyStats());
  });
});
