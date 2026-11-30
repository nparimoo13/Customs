import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { LIMITS, norm, pacificToday, readPuzzleFiles, validatePuzzles } from "./validate-puzzles.mjs";

type Pkg = { name: string; answer: string; reveal: string; [k: string]: unknown };
type P = Record<string, unknown> & { id: number; date: string; packages: Pkg[] };

let counter = 0;
function puzzle(id: number, date: string, overrides: Partial<P> = {}): P {
  const tag = `${id}x${++counter}`;
  const answers = ["A", "B", "NEITHER", "A", "B", "NEITHER", "A"];
  return {
    id,
    date,
    needsReview: true,
    categoryA: { label: `Alpha ${tag}`, emoji: "🅰️" },
    categoryB: { label: `Beta ${tag}`, emoji: "🅱️" },
    shortTitle: "Alpha vs Beta",
    packages: answers.map((answer, i) => ({ name: `Item ${tag} ${i}`, answer, reveal: "True fact." })),
    ...overrides,
  };
}

const file = (name: string, puzzles: unknown) => ({ name, text: JSON.stringify(puzzles) });

/** A valid run of `n` consecutive puzzles starting at id 1 on 2027-01-01. */
function january(n = 3) {
  return Array.from({ length: n }, (_, i) => puzzle(i + 1, `2027-01-${String(i + 1).padStart(2, "0")}`));
}

const check = (files: { name: string; text: string }[], opts = {}) => validatePuzzles(files, { today: "2027-01-01", ...opts });

describe("validatePuzzles", () => {
  it("accepts a valid calendar and reports its extent", () => {
    const res = check([file("2027-01.json", january(3))]);
    expect(res).toEqual({ errors: [], count: 3, last: "2027-01-03" });
  });

  it("checks continuity across month files regardless of file order", () => {
    const dec = [puzzle(1, "2026-12-31")];
    const jan = [puzzle(2, "2027-01-01")];
    expect(check([file("2027-01.json", jan), file("2026-12.json", dec)]).errors).toEqual([]);
  });

  describe("file structure", () => {
    it("rejects invalid JSON and non-array files", () => {
      const { errors } = check([{ name: "2027-01.json", text: "{oops" }, file("2027-02.json", { id: 1 })]);
      expect(errors[0]).toMatch(/^2027-01\.json: invalid JSON/);
      expect(errors[1]).toBe("2027-02.json: top level must be an array");
    });

    it("requires each puzzle to live in its own month's file", () => {
      const { errors } = check([file("2027-02.json", [puzzle(1, "2027-01-01")])]);
      expect(errors).toContain("2027-02.json: #1 (2027-01-01) date is not in 2027-02");
    });

    it("rejects bad ids and dates", () => {
      const { errors } = check([file("2027-01.json", [puzzle(1.5, "2027-01-01"), puzzle(2, "Jan 2")])]);
      expect(errors).toContain("2027-01.json: #1.5 (2027-01-01) id must be an integer");
      expect(errors).toContain("2027-01.json: #2 (Jan 2) bad date");
    });
  });

  describe("puzzle fields", () => {
    const one = (overrides: Partial<P>) => check([file("2027-01.json", [puzzle(1, "2027-01-01", overrides)])]).errors;

    it("requires both category labels and emojis", () => {
      expect(one({ categoryA: { label: " ", emoji: "x" } })).toContain("2027-01.json: #1 (2027-01-01) categoryA.label missing");
      expect(one({ categoryB: { label: "Beta" } })).toContain("2027-01.json: #1 (2027-01-01) categoryB.emoji missing");
      expect(one({ categoryA: undefined })).toEqual(
        expect.arrayContaining([expect.stringContaining("categoryA.label missing"), expect.stringContaining("categoryA.emoji missing")]),
      );
    });

    it("enforces the length limits", () => {
      expect(one({ categoryA: { label: "x".repeat(LIMITS.label + 1), emoji: "x" } })[0]).toMatch(/categoryA\.label longer than 34/);
      expect(one({ shortTitle: "x".repeat(LIMITS.shortTitle + 1) })[0]).toMatch(/shortTitle must be a string of at most 40/);
      expect(one({ shortTitle: 5 as unknown as string })[0]).toMatch(/shortTitle/);
      const long = puzzle(1, "2027-01-01");
      long.packages[0].name = "x".repeat(LIMITS.name + 1);
      long.packages[1].reveal = "y".repeat(LIMITS.reveal + 1);
      const errors = check([file("2027-01.json", [long])]).errors;
      expect(errors).toContain(`2027-01.json: #1 (2027-01-01) package 1 "${long.packages[0].name}" longer than 24 chars`);
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) package 2 reveal longer than 140 chars (141)");
    });

    it("accepts values exactly at the limits", () => {
      const p = puzzle(1, "2027-01-01", {
        categoryA: { label: "x".repeat(LIMITS.label), emoji: "x" },
        shortTitle: "x".repeat(LIMITS.shortTitle),
      });
      p.packages[0].name = "n".repeat(LIMITS.name);
      p.packages[0].reveal = "r".repeat(LIMITS.reveal);
      expect(check([file("2027-01.json", [p])]).errors).toEqual([]);
    });

    it("rejects identical category emojis and a non-boolean review flag", () => {
      const same = { label: "Same", emoji: "🐶" };
      expect(one({ categoryA: same, categoryB: { ...same, label: "Other" } })).toContain(
        "2027-01.json: #1 (2027-01-01) both categories use the same emoji",
      );
      expect(one({ needsReview: "yes" })).toContain("2027-01.json: #1 (2027-01-01) needsReview must be boolean");
    });

    it("requires exactly 7 packages", () => {
      const p = puzzle(1, "2027-01-01");
      expect(one({ packages: p.packages.slice(0, 6) })).toEqual(["2027-01.json: #1 (2027-01-01) must have exactly 7 packages"]);
      expect(one({ packages: undefined })).toEqual(["2027-01.json: #1 (2027-01-01) must have exactly 7 packages"]);
    });
  });

  describe("packages", () => {
    const withPackages = (edit: (pkgs: Pkg[]) => void) => {
      const p = puzzle(1, "2027-01-01");
      edit(p.packages);
      return check([file("2027-01.json", [p])]).errors;
    };

    it("requires a name, a valid answer and a reveal", () => {
      const errors = withPackages((k) => {
        k[0].name = "";
        k[1].answer = "C";
        k[2].reveal = "  ";
      });
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) package 1 name missing");
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) package 2 answer must be A, B or NEITHER");
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) package 3 reveal missing");
    });

    it("rejects unexpected fields", () => {
      const errors = withPackages((k) => {
        k[0].hint = "psst";
      });
      expect(errors).toEqual(["2027-01.json: #1 (2027-01-01) package 1 unexpected fields: hint"]);
    });

    it("needs at least two of each answer", () => {
      const errors = withPackages((k) => {
        k[2].answer = "A";
      });
      expect(errors).toEqual(["2027-01.json: #1 (2027-01-01) needs at least 2 A, 2 B and 2 NEITHER (has 4/2/1)"]);
    });

    it("rejects the same name twice in a puzzle, ignoring accents, case and punctuation", () => {
      const errors = withPackages((k) => {
        k[0].name = "Pokémon";
        k[1].name = "POKE-MON";
      });
      expect(errors).toContain('2027-01.json: #1 (2027-01-01) package 2 "POKE-MON" appears twice in this puzzle');
    });
  });

  describe("across the calendar", () => {
    it("rejects reused dates and ids", () => {
      const a = puzzle(1, "2027-01-01");
      const b = puzzle(1, "2027-01-01");
      const { errors } = check([file("2027-01.json", [a, b])]);
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) date also used by 2027-01.json #1");
      expect(errors).toContain("2027-01.json: #1 (2027-01-01) id also used by 2027-01.json 2027-01-01");
    });

    it("rejects an item name used on another day", () => {
      const [a, b] = january(2);
      b.packages[3].name = `${a.packages[0].name.toUpperCase()}!`;
      const { errors } = check([file("2027-01.json", [a, b])]);
      expect(errors).toEqual([`2027-01.json: #2 (2027-01-02) item "${b.packages[3].name}" already used in 2027-01.json #1`]);
    });

    it("rejects a repeated category pairing in either order", () => {
      const [a, b] = january(2);
      b.categoryA = { ...a.categoryB } as P["categoryA"];
      b.categoryB = { ...a.categoryA } as P["categoryB"];
      const { errors } = check([file("2027-01.json", [a, b])]);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/#2 \(2027-01-02\) pairing ".*" already used by 2027-01\.json #1/);
    });

    it("rejects calendar gaps and non-consecutive ids", () => {
      expect(check([file("2027-01.json", [puzzle(1, "2027-01-01"), puzzle(2, "2027-01-03")])]).errors).toEqual([
        "2027-01.json: calendar gap: no puzzle between 2027-01-01 and 2027-01-03",
      ]);
      expect(check([file("2027-01.json", [puzzle(1, "2027-01-01"), puzzle(5, "2027-01-02")])]).errors).toEqual([
        "2027-01.json: #5 (2027-01-02) should have id 2",
      ]);
    });
  });

  describe("--file", () => {
    it("only reports problems in the chosen file, plus clashes with its items", () => {
      const dec = [puzzle(1, "2026-12-31")];
      const jan = [puzzle(2, "2027-01-01")];
      jan[0].packages[0].name = dec[0].packages[0].name;
      jan[0].packages[6].answer = "Z";
      const files = [file("2026-12.json", dec), file("2027-01.json", jan)];

      const janOnly = check(files, { onlyFile: "2027-01.json" }).errors;
      expect(janOnly.every((e: string) => e.startsWith("2027-01.json"))).toBe(true);
      expect(janOnly).toHaveLength(2);

      const decOnly = check(files, { onlyFile: "2026-12.json" }).errors;
      expect(decOnly).toEqual([`2026-12.json: item "${dec[0].packages[0].name}" also used in 2027-01.json #2`]);
    });
  });

  describe("--runway", () => {
    it("passes when every day in the window has a puzzle", () => {
      expect(check([file("2027-01.json", january(5))], { runway: 5 }).errors).toEqual([]);
      expect(check([file("2027-01.json", january(5))], { runway: 3, today: "2027-01-03" }).errors).toEqual([]);
    });

    it("fails with the count and first missing day when the schedule runs out", () => {
      const { errors } = check([file("2027-01.json", january(5))], { runway: 30, today: "2027-01-03" });
      expect(errors).toEqual(["*: runway: no puzzle for 27 of the next 30 days (first missing: 2027-01-06)"]);
    });

    it("is always reported, even with --file", () => {
      const { errors } = check([file("2027-01.json", january(1))], { runway: 2, onlyFile: "2027-05.json" });
      expect(errors).toHaveLength(1);
    });
  });
});

describe("helpers", () => {
  it("normalizes names for duplicate detection", () => {
    expect(norm("Crème Brûlée")).toBe("cremebrulee");
    expect(norm("Mr. T-Rex 2")).toBe("mrtrex2");
  });

  it("computes today in Pacific time", () => {
    expect(pacificToday(new Date("2026-11-25T07:59:00Z"))).toBe("2026-11-24");
    expect(pacificToday(new Date("2026-11-25T08:00:00Z"))).toBe("2026-11-25");
  });

  it("reads only YYYY-MM.json files from the puzzles folder", () => {
    const files = readPuzzleFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f.name).toMatch(/^\d{4}-\d{2}\.json$/);
  });
});

describe("command line", () => {
  const run = (args: string[]) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, ["scripts/validate-puzzles.mjs", ...args], { encoding: "utf8", stdio: "pipe" }) };
    } catch (e) {
      const err = e as { status: number; stderr: string };
      return { code: err.status, out: err.stderr };
    }
  };

  it("fails with exit code 1 and lists problems when the runway is impossibly long", () => {
    const res = run(["--runway", "100000"]);
    expect(res.code).toBe(1);
    expect(res.out).toMatch(/✗ \d+ problem\(s\):/);
    expect(res.out).toMatch(/runway: no puzzle for/);
  });

  it("prints a summary or a problem list", () => {
    const res = run([]);
    expect(res.out).toMatch(res.code === 0 ? /✓ \d+ puzzles in \d+ file\(s\) look valid/ : /✗ \d+ problem\(s\)/);
  });
});
