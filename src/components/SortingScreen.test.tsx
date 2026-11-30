// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SortingScreen, TIME_LIMIT_MS, VERDICT_MS } from "./SortingScreen";
import { ANSWERS, makePuzzle } from "../test/fixtures";
import type { PlayerAnswer } from "../lib/types";
import { playStamp } from "../lib/sound";

vi.mock("../lib/sound", () => ({ playStamp: vi.fn() }));

const puzzle = makePuzzle();

function setup(props: Partial<Parameters<typeof SortingScreen>[0]> = {}) {
  const onProgress = vi.fn<(a: PlayerAnswer[]) => void>();
  const onComplete = vi.fn<(a: PlayerAnswer[]) => void>();
  const all = { puzzle, initialAnswers: [], sound: false, paused: false, onProgress, onComplete, ...props };
  const utils = render(<SortingScreen {...all} />);
  const rerender = (next: Partial<typeof all>) => utils.rerender(<SortingScreen {...all} {...next} />);
  return { ...utils, onProgress, onComplete, rerender };
}

const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key, ...init });
const binButton = (label: RegExp) => screen.getByRole("button", { name: label });
const stage = () => screen.getByLabelText(/^Package \d+:/);
const swipe = (dx: number, dy: number) => {
  fireEvent.pointerDown(stage(), { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 200 + dx / 2, clientY: 200 + dy / 2 });
  fireEvent.pointerUp(stage(), { pointerId: 1, clientX: 200 + dx, clientY: 200 + dy });
  fireEvent.click(stage());
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  vi.mocked(playStamp).mockClear();
});

describe("SortingScreen", () => {
  it("shows the first package with a full timer", () => {
    setup();
    expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();
    expect(screen.getByText("Item 1")).toBeInTheDocument();
    expect(screen.getByText("⏱ 10s")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Shift progress" })).toHaveAttribute("aria-valuenow", "0");
    expect(binButton(/Fruits/)).toBeEnabled();
    expect(binButton(/Planets/)).toBeEnabled();
    expect(binButton(/Neither/)).toBeEnabled();
  });

  it("clears a correct answer and shows the reveal", () => {
    const { onProgress } = setup();
    fireEvent.click(binButton(/Fruits/));
    expect(onProgress).toHaveBeenLastCalledWith(["A"]);
    expect(screen.getByText("✓ Cleared")).toBeInTheDocument();
    expect(screen.getByText("Reveal 1")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cleared. Item 1 belongs in Fruits. Reveal 1");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText("⏱ —")).toBeInTheDocument();
  });

  it("seizes a wrong answer and names the correct bin", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    const { onProgress } = setup();
    fireEvent.click(binButton(/Planets/));
    expect(onProgress).toHaveBeenLastCalledWith(["B"]);
    expect(screen.getByText("✗ Seized")).toBeInTheDocument();
    expect(screen.getByText(/Correct bin:/).parentElement).toHaveTextContent("Correct bin: 🍎 Fruits");
    expect(vibrate).toHaveBeenCalledWith(60);
  });

  it("locks the answer buttons during the verdict", () => {
    const { onProgress } = setup();
    fireEvent.click(binButton(/Fruits/));
    const buttons = screen.getAllByRole("button", { hidden: true }).filter((b) => b.hasAttribute("disabled"));
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[1]);
    expect(onProgress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["1", "A"],
    ["2", "B"],
    ["3", "NEITHER"],
    ["ArrowLeft", "A"],
    ["ArrowRight", "B"],
    ["ArrowDown", "NEITHER"],
  ])("answers with the %s key", (key, bin) => {
    const { onProgress } = setup();
    press(key);
    expect(onProgress).toHaveBeenLastCalledWith([bin]);
  });

  it("ignores other keys and shortcuts with modifiers", () => {
    const { onProgress } = setup();
    press("4");
    press("a");
    press("1", { ctrlKey: true });
    press("2", { metaKey: true });
    press("3", { altKey: true });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("moves to the next package automatically after the verdict", () => {
    setup();
    press("1");
    tick(VERDICT_MS - 1);
    expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();
    tick(1);
    expect(screen.getByText("Package 2 of 7")).toBeInTheDocument();
    expect(screen.getByText("Item 2")).toBeInTheDocument();
    expect(screen.getByText("⏱ 10s")).toBeInTheDocument();
  });

  it("lets the player skip the verdict with a key, Enter, or the next button", () => {
    const { onProgress } = setup();
    press("1");
    press("2"); // during a verdict any sort key advances instead of answering
    expect(onProgress).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Package 2 of 7")).toBeInTheDocument();

    press("2");
    press("Enter");
    expect(screen.getByText("Package 3 of 7")).toBeInTheDocument();

    press("3");
    fireEvent.click(screen.getByRole("button", { name: /Tap for next package/ }));
    expect(screen.getByText("Package 4 of 7")).toBeInTheDocument();
    expect(onProgress).toHaveBeenLastCalledWith(["A", "B", "NEITHER"]);
  });

  it("moves focus to the verdict, then back to the next package", () => {
    setup();
    press("1");
    expect(screen.getByRole("button", { name: /Tap for next package/ })).toHaveFocus();
    press("Enter");
    expect(stage()).toHaveFocus();
  });

  it("does not double-advance when Enter activates the focused next button", () => {
    setup();
    press("1");
    const next = screen.getByRole("button", { name: /Tap for next package/ });
    fireEvent.keyDown(next, { key: "Enter" });
    expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();
  });

  it("counts down and seizes the package when time runs out", () => {
    const { onProgress } = setup();
    tick(3000);
    expect(screen.getByText("⏱ 7s")).toBeInTheDocument();
    tick(TIME_LIMIT_MS - 3000);
    expect(onProgress).toHaveBeenLastCalledWith([null]);
    expect(screen.getByText("⏱ Too slow — seized")).toBeInTheDocument();
    expect(screen.getByText(/Correct bin:/).parentElement).toHaveTextContent("🍎 Fruits");
  });

  it("gives each package a fresh 10 seconds", () => {
    const { onProgress } = setup();
    tick(9000);
    press("1");
    tick(VERDICT_MS);
    tick(9000);
    expect(onProgress).toHaveBeenCalledTimes(1);
    tick(1000);
    expect(onProgress).toHaveBeenLastCalledWith(["A", null]);
  });

  it("pauses the timer and the verdict while a dialog is open", () => {
    const { onProgress, rerender } = setup({ paused: true });
    tick(TIME_LIMIT_MS * 2);
    expect(onProgress).not.toHaveBeenCalled();
    press("1");
    expect(onProgress).not.toHaveBeenCalled();

    rerender({ paused: false });
    tick(5000);
    expect(screen.getByText("⏱ 5s")).toBeInTheDocument();
    press("1");
    rerender({ paused: true });
    tick(VERDICT_MS * 2);
    expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();
    rerender({ paused: false });
    tick(VERDICT_MS);
    expect(screen.getByText("Package 2 of 7")).toBeInTheDocument();
  });

  it("pauses the timer while the tab is hidden", () => {
    const { onProgress } = setup();
    tick(4000);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    tick(TIME_LIMIT_MS);
    expect(onProgress).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    tick(5900);
    expect(onProgress).not.toHaveBeenCalled();
    tick(200);
    expect(onProgress).toHaveBeenLastCalledWith([null]);
  });

  it("completes the shift after the seventh verdict", () => {
    const { onComplete } = setup();
    const keys = { A: "1", B: "2", NEITHER: "3" } as const;
    ANSWERS.forEach((bin, i) => {
      press(keys[bin]);
      if (i < 6) press("Enter");
    });
    expect(screen.getByText("Tap for results →")).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    tick(VERDICT_MS);
    expect(onComplete).toHaveBeenCalledWith(ANSWERS);
  });

  it("resumes from saved answers", () => {
    const { onProgress, onComplete } = setup({ initialAnswers: ["A", "B", "A"] });
    expect(screen.getByText("Package 4 of 7")).toBeInTheDocument();
    expect(screen.getByText("Item 4")).toBeInTheDocument();
    press("1");
    expect(onProgress).toHaveBeenLastCalledWith(["A", "B", "A", "A"]);
    for (let i = 0; i < 3; i++) {
      press("Enter");
      press("2");
    }
    press("Enter");
    expect(onComplete).toHaveBeenCalledWith(["A", "B", "A", "A", "B", "B", "B"]);
  });

  it("renders nothing if every package is already answered", () => {
    const { container } = setup({ initialAnswers: ANSWERS });
    expect(container).toBeEmptyDOMElement();
  });

  describe("swipes", () => {
    it.each([
      [-100, 0, "A"],
      [100, 10, "B"],
      [10, 100, "NEITHER"],
    ])("dx=%i dy=%i sorts into %s", (dx, dy, bin) => {
      const { onProgress } = setup();
      swipe(dx, dy);
      expect(onProgress).toHaveBeenLastCalledWith([bin]);
      // the click that ends a swipe must not skip the verdict
      expect(screen.getByText("Package 1 of 7")).toBeInTheDocument();
    });

    it("ignores short drags and upward swipes", () => {
      const { onProgress } = setup();
      swipe(40, 0);
      swipe(0, -150);
      expect(onProgress).not.toHaveBeenCalled();
    });

    it("ignores the end of a different pointer", () => {
      const { onProgress } = setup();
      fireEvent.pointerDown(stage(), { pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(stage(), { pointerId: 2, clientX: 300, clientY: 0 });
      fireEvent.pointerUp(stage(), { pointerId: 2, clientX: 300, clientY: 0 });
      expect(onProgress).not.toHaveBeenCalled();
    });

    it("advances when the player taps the package during a verdict", () => {
      setup();
      press("1");
      fireEvent.pointerDown(stage(), { pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerUp(stage(), { pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.click(stage());
      expect(screen.getByText("Package 2 of 7")).toBeInTheDocument();
    });
  });

  describe("sound", () => {
    it("is silent by default", () => {
      setup();
      press("1");
      expect(playStamp).not.toHaveBeenCalled();
    });

    it("plays a stamp that matches the verdict when enabled", () => {
      setup({ sound: true });
      press("1");
      expect(playStamp).toHaveBeenLastCalledWith(true);
      press("Enter");
      press("1");
      expect(playStamp).toHaveBeenLastCalledWith(false);
    });
  });
});
