import { describe, expect, it } from "vitest";
import { binEmoji, binLabel, binName } from "./bins";
import { makePuzzle } from "../test/fixtures";

const puzzle = makePuzzle();

describe("bins", () => {
  it.each([
    ["A", "Fruits", "🍎"],
    ["B", "Planets", "🪐"],
    ["NEITHER", "Neither", "🚫"],
    [null, "Out of time", "⏱️"],
  ] as const)("%s → %s %s", (bin, name, emoji) => {
    expect(binName(puzzle, bin)).toBe(name);
    expect(binEmoji(puzzle, bin)).toBe(emoji);
    expect(binLabel(puzzle, bin)).toBe(`${emoji} ${name}`);
  });
});
