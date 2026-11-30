import { describe, expect, it, vi } from "vitest";
import { SHARE_URL, shareResult, shareText } from "./share";
import november from "../puzzles/2026-11.json";
import type { PlayerAnswer, Puzzle } from "./types";

const day1 = (november as Puzzle[])[0];
const perfect = day1.packages.map((p) => p.answer);

describe("shareText", () => {
  it("matches the spec example format", () => {
    const answers: PlayerAnswer[] = [...perfect];
    answers[2] = "A"; // Agumon wrong
    answers[4] = "A"; // Ditropan wrong
    const puzzle: Puzzle = { ...day1, id: 12 };
    expect(shareText(puzzle, answers)).toBe(
      ["CUSTOMS #12 🛃 Pokémon vs Prescription Meds", "🟩🟩🟥🟩🟥🟩🟩  5/7", "Seized: Agumon 😭", "customs.game"].join(
        "\n",
      ),
    );
  });

  it("says Perfect shift on 7/7", () => {
    const text = shareText(day1, perfect);
    expect(text).toContain("🟩🟩🟩🟩🟩🟩🟩  7/7");
    expect(text).toContain("Perfect shift 🫡");
    expect(text).not.toContain("Seized:");
  });

  it("names the first mistake, counting timeouts", () => {
    const answers: PlayerAnswer[] = [null, ...perfect.slice(1)];
    expect(shareText(day1, answers)).toContain("Seized: Xatu 😭");
  });

  it("uses the colour-blind palette when asked", () => {
    const answers: PlayerAnswer[] = [...perfect];
    answers[0] = "B";
    const text = shareText(day1, answers, true);
    expect(text).toContain("🟧🟦🟦🟦🟦🟦🟦  6/7");
    expect(text).not.toMatch(/🟩|🟥/u);
  });

  it("falls back to 'A vs B' when no short title is set", () => {
    const { shortTitle: _unused, ...rest } = day1;
    void _unused;
    expect(shareText(rest, perfect).split("\n")[0]).toBe("CUSTOMS #1 🛃 Pokémon vs Prescription medications");
  });

  it("scores an unfinished or all-timeout shift as all misses", () => {
    expect(shareText(day1, [])).toContain(`🟥🟥🟥🟥🟥🟥🟥  0/7\nSeized: ${day1.packages[0].name} 😭`);
    expect(shareText(day1, Array(7).fill(null))).toContain("0/7");
  });

  it("never reveals answers, only the grid and the first seized name", () => {
    const answers: PlayerAnswer[] = [...perfect];
    answers[6] = null;
    const text = shareText(day1, answers);
    expect(text.split("\n")).toHaveLength(4);
    expect(text.endsWith(SHARE_URL)).toBe(true);
    for (const pkg of day1.packages.slice(0, 6)) expect(text).not.toContain(pkg.name);
    expect(text).not.toMatch(/reveal/i);
  });
});

describe("shareResult", () => {
  const TEXT = "CUSTOMS #1";

  function env({
    coarse = false,
    share,
    writeText,
    execCommand = () => true,
  }: {
    coarse?: boolean;
    share?: (data: ShareData) => Promise<void>;
    writeText?: (t: string) => Promise<void>;
    execCommand?: () => boolean;
  }) {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: coarse && q === "(pointer: coarse)" }));
    vi.stubGlobal("navigator", { share, clipboard: writeText ? { writeText } : undefined });
    const textarea = { value: "", style: {}, setAttribute: vi.fn(), select: vi.fn() };
    const document = {
      createElement: vi.fn(() => textarea),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn(execCommand),
    };
    vi.stubGlobal("document", document);
    return { document, textarea };
  }

  it("opens the native share sheet on touch devices", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    env({ coarse: true, share, writeText });
    expect(await shareResult(TEXT)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: TEXT });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("reports a dismissed share sheet as cancelled", async () => {
    const writeText = vi.fn(async () => {});
    env({ coarse: true, share: () => Promise.reject(new DOMException("dismissed", "AbortError")), writeText });
    expect(await shareResult(TEXT)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when sharing fails for another reason", async () => {
    const writeText = vi.fn(async () => {});
    env({ coarse: true, share: () => Promise.reject(new DOMException("nope", "NotAllowedError")), writeText });
    expect(await shareResult(TEXT)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(TEXT);
  });

  it("copies to the clipboard on desktop even if share is available", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    env({ coarse: false, share, writeText });
    expect(await shareResult(TEXT)).toBe("copied");
    expect(share).not.toHaveBeenCalled();
  });

  it("uses a hidden textarea when the clipboard API is missing or blocked", async () => {
    const { document, textarea } = env({ writeText: () => Promise.reject(new Error("denied")) });
    expect(await shareResult(TEXT)).toBe("copied");
    expect(textarea.value).toBe(TEXT);
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(document.body.removeChild).toHaveBeenCalledWith(textarea);

    env({});
    expect(await shareResult(TEXT)).toBe("copied");
  });

  it("reports failure when nothing can copy", async () => {
    env({ execCommand: () => false });
    expect(await shareResult(TEXT)).toBe("failed");
    env({
      execCommand: () => {
        throw new Error("unsupported");
      },
    });
    expect(await shareResult(TEXT)).toBe("failed");
  });
});
