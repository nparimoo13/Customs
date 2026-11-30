// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { loadPuzzle } from "./lib/puzzle";
import { reloadPage } from "./lib/reload";
import { loadGame, loadSettings, loadStats, saveGame, saveSettings, DEFAULT_SETTINGS } from "./lib/storage";
import { ANSWERS, makePuzzle } from "./test/fixtures";
import type { Bin } from "./lib/types";

vi.mock("./lib/puzzle", async (orig) => ({ ...(await orig<typeof import("./lib/puzzle")>()), loadPuzzle: vi.fn() }));
vi.mock("./lib/reload", () => ({ reloadPage: vi.fn() }));
vi.mock("./lib/sound", () => ({ playStamp: vi.fn() }));

const puzzle = makePuzzle(); // dated 2026-12-05
const NOON_PT = new Date("2026-12-05T20:00:00Z");
const BIN_BUTTON: Record<Bin, RegExp> = { A: /Fruits/, B: /Planets/, NEITHER: /Neither/ };

async function start({ seenHowTo = true } = {}) {
  if (seenHowTo) saveSettings({ ...DEFAULT_SETTINGS, seenHowTo: true });
  const view = render(<App />);
  await screen.findByRole("banner");
  return view;
}

function sort(bin: Bin) {
  fireEvent.click(screen.getByRole("button", { name: BIN_BUTTON[bin] }));
  fireEvent.click(screen.getByRole("button", { name: /Tap for (next package|results)/ }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOON_PT);
  vi.mocked(loadPuzzle).mockReset().mockResolvedValue(puzzle);
  vi.mocked(reloadPage).mockReset();
  window.history.replaceState({}, "", "/");
});

describe("loading", () => {
  it("shows a loading message, then today's manifest", async () => {
    render(<App />);
    expect(screen.getByRole("status")).toHaveTextContent("Unloading today's shipment…");
    expect(await screen.findByRole("heading", { name: "Today's manifest" })).toBeInTheDocument();
    expect(loadPuzzle).toHaveBeenCalledWith("2026-12-05");
  });

  it("asks for the Pacific date, even late in the evening elsewhere", async () => {
    vi.setSystemTime(new Date("2026-12-06T07:30:00Z")); // 11:30 PM Dec 5 in California, Dec 6 in UTC
    await start();
    expect(loadPuzzle).toHaveBeenCalledWith("2026-12-05");
  });

  it("honours ?date= in dev builds", async () => {
    window.history.replaceState({}, "", "/?date=2027-01-02");
    await start();
    expect(loadPuzzle).toHaveBeenCalledWith(import.meta.env.DEV ? "2027-01-02" : "2026-12-05");
  });

  it("explains when the puzzle can't be loaded", async () => {
    vi.mocked(loadPuzzle).mockRejectedValue(new Error("offline"));
    render(<App />);
    expect(await screen.findByText("The truck broke down. Refresh to try again.")).toBeInTheDocument();
  });
});

describe("first visit", () => {
  it("opens the briefing once and remembers that it was seen", async () => {
    await start({ seenHowTo: false });
    expect(screen.getByRole("dialog", { name: "Officer briefing" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Understood" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(loadSettings().seenHowTo).toBe(true);
  });

  it("doesn't open the briefing for returning players", async () => {
    await start();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a full shift", () => {
  it("plays from intro to results and records the result", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();

    ANSWERS.forEach((bin) => sort(bin));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7/7");
    expect(screen.getByText("Chief Inspector")).toBeInTheDocument();
    expect(screen.getByText(/Perfect shift 🫡/)).toBeInTheDocument();
    expect(loadGame(puzzle.date, puzzle.id)).toEqual({ date: puzzle.date, puzzleId: puzzle.id, answers: ANSWERS, completed: true });
    expect(loadStats()).toMatchObject({ gamesPlayed: 1, wins: 1, currentStreak: 1, lastPlayedDate: puzzle.date });
  });

  it("saves every answer as it is given", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    sort("A");
    sort("A");
    expect(loadGame(puzzle.date, puzzle.id)).toEqual({ date: puzzle.date, puzzleId: puzzle.id, answers: ["A", "A"], completed: false });
    expect(loadStats().gamesPlayed).toBe(0);
  });

  it("records a loss and names the first seized package", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    ["B", "A", "A", "B", "A", "A", "B"].forEach((bin) => sort(bin as Bin));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("0/7");
    expect(screen.getByText(/Seized: Item 1 😭/)).toBeInTheDocument();
    expect(loadStats()).toMatchObject({ gamesPlayed: 1, wins: 0, currentStreak: 0 });
  });
});

describe("returning on the same day", () => {
  it("resumes a shift in progress at the next package", async () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: ["A", "B", "NEITHER"], completed: false });
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Resume shift" }));
    expect(screen.getByText("Package 4 of 7")).toBeInTheDocument();
    ANSWERS.slice(3).forEach((bin) => sort(bin));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7/7");
  });

  it("shows the locked results of a finished shift", async () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: ANSWERS, completed: true });
    await start({ seenHowTo: false });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7/7");
    expect(screen.queryByRole("button", { name: /Start shift|Resume shift/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never records a locked shift a second time", async () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: ANSWERS, completed: true });
    await start(); // stats were cleared, so nothing in them marks today as played
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7/7");
    expect(loadStats().gamesPlayed).toBe(0);
  });

  it("finishes a shift that was reloaded during its final verdict", async () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: ANSWERS, completed: false });
    await start();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("7/7");
    expect(loadGame(puzzle.date, puzzle.id)?.completed).toBe(true);
    expect(loadStats().gamesPlayed).toBe(1);
  });

  it("ignores a save from a different puzzle on the same date", async () => {
    saveGame({ date: puzzle.date, puzzleId: 999, answers: ANSWERS, completed: true });
    await start();
    expect(screen.getByRole("button", { name: "Start shift" })).toBeInTheDocument();
  });
});

describe("header controls", () => {
  it("toggles the stamp sound and remembers it", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Unmute stamp sound" }));
    expect(screen.getByRole("button", { name: "Mute stamp sound" })).toHaveAttribute("aria-pressed", "true");
    expect(loadSettings().sound).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Mute stamp sound" }));
    expect(loadSettings().sound).toBe(false);
  });

  it("opens and closes the briefing, stats and settings", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "How to play" }));
    expect(screen.getByRole("dialog", { name: "Officer briefing" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Understood" }));

    fireEvent.click(screen.getByRole("button", { name: "Statistics" }));
    expect(screen.getByRole("dialog", { name: "Service record" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog", { name: "Desk settings" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("applies the colour-blind setting to the share card", async () => {
    saveGame({ date: puzzle.date, puzzleId: puzzle.id, answers: ANSWERS, completed: true });
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("switch", { name: /Colour-blind/ }));
    expect(screen.getByText(/CUSTOMS #42/).textContent).toContain("🟦🟦🟦🟦🟦🟦🟦");
    expect(loadSettings().colorBlind).toBe(true);
  });

  it("pauses the shift while a dialog is open", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"] });
    vi.setSystemTime(NOON_PT);
    await act(async () => {
      render(<App />);
    });
    fireEvent.click(screen.getByRole("button", { name: "Understood" }));
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    fireEvent.click(screen.getByRole("button", { name: "Statistics" }));
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByText("⏱ 10s")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText("⏱ 7s")).toBeInTheDocument();
  });
});

describe("midnight rollover", () => {
  async function startWithClock() {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-06T07:59:00Z")); // 11:59 PM PST, Dec 5
    await start();
  }

  it("reloads for the new puzzle shortly after midnight Pacific", async () => {
    await startWithClock();
    act(() => vi.advanceTimersByTime(30_000));
    expect(reloadPage).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(30_000)); // 12:00 AM PST
    expect(reloadPage).toHaveBeenCalled();
  });

  it("checks again when the player returns to the tab", async () => {
    await startWithClock();
    vi.setSystemTime(new Date("2026-12-06T16:00:00Z"));
    fireEvent(document, new Event("visibilitychange"));
    expect(reloadPage).toHaveBeenCalled();
  });

  it("never interrupts a shift in progress", async () => {
    await startWithClock();
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    vi.setSystemTime(new Date("2026-12-06T09:00:00Z"));
    act(() => vi.advanceTimersByTime(60_000));
    fireEvent(document, new Event("visibilitychange"));
    expect(reloadPage).not.toHaveBeenCalled();
  });
});
