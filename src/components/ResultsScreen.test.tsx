// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ResultsScreen } from "./ResultsScreen";
import { answersScoring, makePuzzle, makeStats } from "../test/fixtures";
import { applyResult, emptyStats } from "../lib/storage";
import type { PlayerAnswer } from "../lib/types";

const puzzle = makePuzzle();

function setup(answers: PlayerAnswer[], extra: { colorBlind?: boolean } = {}) {
  const onNewDay = vi.fn();
  const stats = applyResult(emptyStats(), puzzle.date, answers.filter((a, i) => a === puzzle.packages[i].answer).length);
  render(
    <ResultsScreen
      puzzle={puzzle}
      answers={answers}
      stats={stats}
      today={puzzle.date}
      colorBlind={extra.colorBlind ?? false}
      onNewDay={onNewDay}
    />,
  );
  return { onNewDay };
}

describe("ResultsScreen", () => {
  it.each([
    [7, "Chief Inspector", "🟩🟩🟩🟩🟩🟩🟩"],
    [5, "Senior Officer", "🟩🟩🟩🟩🟩🟥🟥"],
    [3, "Trainee", "🟩🟩🟩🟥🟥🟥🟥"],
    [0, "Smuggler's Best Friend", "🟥🟥🟥🟥🟥🟥🟥"],
  ])("shows score %i as %s", (score, rank, grid) => {
    setup(answersScoring(score));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`${score}/7`);
    expect(screen.getByText(rank)).toBeInTheDocument();
    expect(screen.getByLabelText(`${score} cleared, ${7 - score} seized`)).toHaveTextContent(grid);
    expect(screen.getByText(`Customs #42 · Shift report`)).toBeInTheDocument();
  });

  it("shows the exact share card", () => {
    setup(answersScoring(6));
    expect(screen.getByText(/CUSTOMS #42/).textContent).toBe(
      "CUSTOMS #42 🛃 Fruits vs Planets\n🟩🟩🟩🟩🟩🟩🟥  6/7\nSeized: Item 7 😭\ncustoms.game",
    );
  });

  it("uses the colour-blind palette when enabled", () => {
    setup(answersScoring(6), { colorBlind: true });
    expect(screen.getByLabelText("6 cleared, 1 seized")).toHaveTextContent("🟦🟦🟦🟦🟦🟦🟧");
    expect(screen.getByText(/CUSTOMS #42/).textContent).toContain("🟦🟦🟦🟦🟦🟦🟧  6/7");
  });

  it("lists every package with the correct bin, the player's wrong answer, and the reveal", () => {
    const answers = answersScoring(7);
    answers[1] = "A";
    answers[2] = null;
    setup(answers);
    const log = screen.getByRole("heading", { name: "Inspection log" }).nextElementSibling as HTMLElement;
    const rows = within(log).getAllByRole("listitem");
    expect(rows).toHaveLength(7);

    expect(within(rows[0]).getByLabelText("Correct")).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent("Correct: 🍎 Fruits");
    expect(rows[0]).not.toHaveTextContent("You:");
    expect(rows[0]).toHaveTextContent("Reveal 1");

    expect(within(rows[1]).getByLabelText("Wrong")).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("Correct: 🪐 Planets");
    expect(rows[1]).toHaveTextContent("You: 🍎 Fruits");

    expect(rows[2]).toHaveTextContent("You: ⏱️ Out of time");
  });

  it("shows the service record with today's score highlighted", () => {
    setup(answersScoring(7));
    expect(screen.getByRole("heading", { name: "Service record" })).toBeInTheDocument();
    expect(screen.getByText("Scored 7:")).toBeInTheDocument();
  });

  it("counts down to the next shift at midnight Pacific and reloads when it arrives", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-06T07:59:55Z")); // 11:59:55 PM PST
    const { onNewDay } = setup(answersScoring(7));
    expect(screen.getByRole("timer")).toHaveTextContent("00:00:05");
    expect(screen.getByText("New puzzle every day at midnight Pacific time")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("timer")).toHaveTextContent("00:00:03");
    expect(onNewDay).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(2000));
    expect(onNewDay).toHaveBeenCalled();
  });

  it("formats a long countdown in hours", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-05T20:30:00Z")); // 12:30 PM PST
    setup(answersScoring(7));
    expect(screen.getByRole("timer")).toHaveTextContent("11:30:00");
  });
});

describe("ResultsScreen stats", () => {
  it("reflects stats passed in", () => {
    render(
      <ResultsScreen
        puzzle={puzzle}
        answers={answersScoring(7)}
        stats={makeStats({ gamesPlayed: 10, wins: 9, currentStreak: 4, maxStreak: 6, lastWinDate: puzzle.date })}
        today={puzzle.date}
        colorBlind={false}
        onNewDay={() => {}}
      />,
    );
    const tile = (label: string) => screen.getByText(label).nextElementSibling;
    expect(tile("Played")).toHaveTextContent("10");
    expect(tile("Win %")).toHaveTextContent("90");
    expect(tile("Streak")).toHaveTextContent("4");
    expect(tile("Max streak")).toHaveTextContent("6");
  });
});
