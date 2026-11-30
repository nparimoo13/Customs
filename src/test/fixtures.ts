import type { Bin, PlayerAnswer, Puzzle, Stats } from "../lib/types";
import { emptyStats } from "../lib/storage";

export const ANSWERS: Bin[] = ["A", "B", "NEITHER", "A", "B", "NEITHER", "A"];

export function makePuzzle(overrides: Partial<Puzzle> = {}): Puzzle {
  return {
    id: 42,
    date: "2026-12-05",
    categoryA: { label: "Fruits", emoji: "🍎" },
    categoryB: { label: "Planets", emoji: "🪐" },
    shortTitle: "Fruits vs Planets",
    packages: ANSWERS.map((answer, i) => ({ name: `Item ${i + 1}`, answer, reveal: `Reveal ${i + 1}` })),
    ...overrides,
  };
}

/** Answers that get exactly `correct` of the first packages right and the rest wrong. */
export function answersScoring(correct: number, puzzle: Puzzle = makePuzzle()): PlayerAnswer[] {
  return puzzle.packages.map((p, i) => (i < correct ? p.answer : p.answer === "A" ? "B" : "A"));
}

export function makeStats(overrides: Partial<Stats> = {}): Stats {
  return { ...emptyStats(), ...overrides };
}
