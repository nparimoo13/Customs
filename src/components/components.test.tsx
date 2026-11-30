// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntroScreen } from "./IntroScreen";
import { HowToPlay } from "./HowToPlay";
import { Modal } from "./Modal";
import { PackageCard } from "./PackageCard";
import { SettingsModal } from "./SettingsModal";
import { ShareButton } from "./ShareButton";
import { StatsModal } from "./StatsModal";
import { StatsPanel } from "./StatsPanel";
import { makePuzzle, makeStats } from "../test/fixtures";
import { DEFAULT_SETTINGS } from "../lib/storage";
import { shareResult } from "../lib/share";

vi.mock("../lib/share", async (orig) => ({ ...(await orig<typeof import("../lib/share")>()), shareResult: vi.fn() }));

describe("IntroScreen", () => {
  it("shows today's manifest", () => {
    render(<IntroScreen puzzle={makePuzzle()} resuming={false} onStart={() => {}} />);
    expect(screen.getByRole("heading", { name: "Today's manifest" })).toBeInTheDocument();
    expect(screen.getByText("Form C-042")).toBeInTheDocument();
    expect(screen.getByText("Fruits")).toBeInTheDocument();
    expect(screen.getByText("Planets")).toBeInTheDocument();
    expect(screen.getByText("7 packages · 10 seconds each")).toBeInTheDocument();
    expect(screen.getByText(/Saturday, December 5/)).toBeInTheDocument();
  });

  it("starts or resumes the shift", () => {
    const onStart = vi.fn();
    const { rerender } = render(<IntroScreen puzzle={makePuzzle()} resuming={false} onStart={onStart} />);
    fireEvent.click(screen.getByRole("button", { name: "Start shift" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    rerender(<IntroScreen puzzle={makePuzzle()} resuming onStart={onStart} />);
    fireEvent.click(screen.getByRole("button", { name: "Resume shift" }));
    expect(onStart).toHaveBeenCalledTimes(2);
  });

  it("flags unreviewed puzzles in dev builds only", () => {
    const { rerender } = render(<IntroScreen puzzle={makePuzzle({ needsReview: true })} resuming={false} onStart={() => {}} />);
    expect(screen.queryByText(/marked needsReview/) !== null).toBe(import.meta.env.DEV);
    rerender(<IntroScreen puzzle={makePuzzle()} resuming={false} onStart={() => {}} />);
    expect(screen.queryByText(/marked needsReview/)).toBeNull();
  });
});

describe("PackageCard", () => {
  it("shows the name and a padded package number", () => {
    render(<PackageCard name="Xatu" number={3} />);
    expect(screen.getByText("Xatu")).toBeInTheDocument();
    expect(screen.getByText("Pkg #003")).toBeInTheDocument();
    expect(screen.queryByText(/Cleared|Seized/)).toBeNull();
  });

  it("stamps the verdict", () => {
    const { rerender } = render(<PackageCard name="Xatu" number={1} verdict />);
    expect(screen.getByText("Cleared")).toBeInTheDocument();
    rerender(<PackageCard name="Xatu" number={1} verdict={false} />);
    expect(screen.getByText("Seized")).toBeInTheDocument();
  });

  it("shrinks long names to fit", () => {
    const { rerender } = render(<PackageCard name="Xatu" number={1} />);
    expect(screen.getByText("Xatu")).toHaveClass("text-4xl");
    rerender(<PackageCard name="Wigglytuff" number={1} />);
    expect(screen.getByText("Wigglytuff")).toHaveClass("text-3xl");
    rerender(<PackageCard name="Akzidenz-Grotesk" number={1} />);
    expect(screen.getByText("Akzidenz-Grotesk")).toHaveClass("text-2xl");
  });

  it("follows the player's drag", () => {
    const { container } = render(<PackageCard name="Xatu" number={1} dragX={50} dragY={10} />);
    expect(container.querySelector(".cardboard")).toHaveStyle({ transform: "translate(50px, 10px) rotate(2deg)" });
  });
});

describe("Modal", () => {
  it("opens and closes with its prop", () => {
    const { rerender } = render(
      <Modal open={false} title="Box" onClose={() => {}}>
        inside
      </Modal>,
    );
    const dialog = screen.getByText("inside").closest("dialog")!;
    expect(dialog).not.toHaveAttribute("open");
    rerender(
      <Modal open title="Box" onClose={() => {}}>
        inside
      </Modal>,
    );
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByRole("dialog", { name: "Box" })).toBe(dialog);
    rerender(
      <Modal open={false} title="Box" onClose={() => {}}>
        inside
      </Modal>,
    );
    expect(dialog).not.toHaveAttribute("open");
  });

  it("closes from the × button, the backdrop, or the browser (Escape)", () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Box" onClose={onClose}>
        <p>inside</p>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(dialog);
    fireEvent.click(screen.getByText("inside")); // clicks inside the panel don't close it
    fireEvent(dialog, new Event("close"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("HowToPlay", () => {
  it("explains the three steps and closes on Understood", () => {
    const onClose = vi.fn();
    render(<HowToPlay open onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Officer briefing" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    expect(dialog).toHaveTextContent("10 seconds per package");
    expect(dialog).toHaveTextContent("1 / 2 / 3");
    fireEvent.click(screen.getByRole("button", { name: "Understood" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("SettingsModal", () => {
  it("toggles sound and the colour-blind palette", () => {
    const onChange = vi.fn();
    const { rerender } = render(<SettingsModal open onClose={() => {}} settings={DEFAULT_SETTINGS} onChange={onChange} />);
    const sound = screen.getByRole("switch", { name: /Stamp sound/ });
    const palette = screen.getByRole("switch", { name: /Colour-blind/ });
    expect(sound).not.toBeChecked();
    expect(palette).not.toBeChecked();

    fireEvent.click(sound);
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, sound: true });
    fireEvent.click(palette);
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, colorBlind: true });

    rerender(<SettingsModal open onClose={() => {}} settings={{ ...DEFAULT_SETTINGS, sound: true }} onChange={onChange} />);
    expect(screen.getByRole("switch", { name: /Stamp sound/ })).toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: /Stamp sound/ }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, sound: false });
  });
});

describe("StatsPanel", () => {
  it("shows the tiles and a distribution bar for every score", () => {
    const stats = makeStats({
      gamesPlayed: 4,
      wins: 3,
      currentStreak: 2,
      maxStreak: 3,
      distribution: [0, 0, 0, 1, 0, 1, 0, 2],
      lastWinDate: "2026-12-04",
    });
    render(<StatsPanel stats={stats} today="2026-12-05" highlight={7} />);
    const tile = (label: string) => screen.getByText(label).nextElementSibling;
    expect(tile("Played")).toHaveTextContent("4");
    expect(tile("Win %")).toHaveTextContent("75");
    expect(tile("Streak")).toHaveTextContent("2");
    expect(tile("Max streak")).toHaveTextContent("3");

    const bars = within(screen.getByRole("list", { name: "Score distribution" })).getAllByRole("listitem");
    expect(bars.map((b) => b.textContent)).toEqual(["7Scored 7: 2", "6Scored 6: 0", "5Scored 5: 1", "4Scored 4: 0", "3Scored 3: 1", "2Scored 2: 0", "1Scored 1: 0", "0Scored 0: 0"]);
    const bar = (score: number) => screen.getByText(`Scored ${score}:`).parentElement!;
    expect(bar(7)).toHaveClass("bg-cleared");
    expect(bar(7)).toHaveStyle({ width: "100%" });
    expect(bar(5)).toHaveClass("bg-ink-soft");
    expect(bar(5)).toHaveStyle({ width: "50%" });
    expect(bar(0)).toHaveStyle({ width: "8%" });
  });

  it("shows a broken streak as 0", () => {
    render(<StatsPanel stats={makeStats({ currentStreak: 5, maxStreak: 5, lastWinDate: "2026-12-01" })} today="2026-12-05" />);
    expect(screen.getByText("Streak").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Max streak").nextElementSibling).toHaveTextContent("5");
  });

  it("renders inside the stats modal", () => {
    render(<StatsModal open onClose={() => {}} stats={makeStats({ gamesPlayed: 2 })} today="2026-12-05" />);
    expect(within(screen.getByRole("dialog", { name: "Service record" })).getByText("Played").nextElementSibling).toHaveTextContent("2");
  });
});

describe("ShareButton", () => {
  it.each([
    ["shared", "Shared!"],
    ["copied", "Copied to clipboard — paste it in the group chat."],
    ["failed", "Couldn't copy automatically. Select the text above and copy it."],
    ["cancelled", ""],
  ] as const)("reports %s", async (outcome, message) => {
    vi.mocked(shareResult).mockResolvedValue(outcome);
    render(<ShareButton text="CUSTOMS #1" />);
    fireEvent.click(screen.getByRole("button", { name: /Share/ }));
    expect(shareResult).toHaveBeenCalledWith("CUSTOMS #1");
    const status = screen.getByRole("status");
    if (message) expect(await screen.findByText(message)).toBe(status);
    else await vi.waitFor(() => expect(status).toBeEmptyDOMElement());
  });
});
