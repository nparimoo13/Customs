# CUSTOMS 🛃

A daily browser sorting game. You're a customs officer at the border desk: sort names into the right category before the next package arrives. One puzzle per calendar day, about 90 seconds per shift, with a reveal after every answer and a share card for the group chat.

Built with Vite, React, TypeScript, and Tailwind CSS. There is no backend: puzzles are static JSON, and progress lives in `localStorage`.

## How to play

Each day you get a new **manifest** — two categories (for example, Pokémon vs prescription medications) and **seven packages**, each labeled with a single name.

1. **Read the label** — Packages arrive one at a time. You have **10 seconds** per package. If the timer runs out, that package counts as wrong.
2. **Sort it** — Decide whether the name belongs in **Category A**, **Category B**, or **Neither** (decoys and trick names that fit neither side).
3. **Get stamped** — After you choose, you see **CLEARED** or **SEIZED**, then a short reveal explaining the answer. Some names are near-miss decoys from a related but wrong set — trust nothing.

**Controls**

- Tap the category buttons on screen.
- Keyboard: **1** = Category A, **2** = Category B, **3** = Neither (or **←** / **→** / **↓**).
- Touch: swipe **left**, **right**, or **down** for A, B, or Neither.

**Scoring**

- Score **5 or more** correct out of 7 to **win** the shift.
- **7** — Chief Inspector · **5–6** — Senior Officer · **3–4** — Trainee · **0–2** — Smuggler's Best Friend.
- A daily **streak** counts consecutive days you win; a loss or a missed day resets it.

**Tips**

- Open **Officer briefing** (?) in the app anytime for the same rules.
- Progress is saved as you go — you can close the tab and **resume** mid-shift, or see locked results after you finish.
- A **new shift** unlocks every day at **12:00 AM Pacific time** — the same puzzle for everyone, everywhere.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest unit + component tests
npm run test:coverage   # same, with a coverage report (fails under 90% lines / 85% branches)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
```

Requires Node 20.19+ or 22.12+.

### Previewing other days

In dev builds only, add `?date=YYYY-MM-DD`:

```
http://localhost:5173/?date=2026-11-27
```

Production builds ignore the parameter. To replay a day in dev, clear the site's `localStorage` (keys start with `customs:v1:`).

## Adding a new day's puzzle

Puzzles live in one file per month: `src/puzzles/YYYY-MM.json` (for example `src/puzzles/2027-12.json`). Each file is an array of puzzles. Days are **Pacific-time calendar days**: the puzzle dated `2027-12-01` goes live at 12:00 AM Pacific on December 1 for every player, wherever they are.

1. Open (or create) the month file and append an object with the next `id` and its date:

```json
{
  "id": 373,
  "date": "2027-12-01",
  "needsReview": true,
  "categoryA": { "label": "Pokémon", "emoji": "⚡" },
  "categoryB": { "label": "Prescription medications", "emoji": "💊" },
  "shortTitle": "Pokémon vs Prescription Meds",
  "packages": [
    { "name": "Xatu", "answer": "A", "reveal": "A psychic bird Pokémon — not a sleeping pill." }
  ]
}
```

2. Run `npm run validate` (structure, duplicates, calendar gaps) and `npm test`.
3. Preview it with `?date=` in dev, then deploy.

### Content rules

**Structure** (enforced by `npm run validate`):

- Exactly 7 packages. `answer` is `"A"`, `"B"`, or `"NEITHER"`, with at least 2 of each.
- Item names are at most 24 characters, reveals at most 140, category labels at most 34, and `shortTitle` at most 40.
- No item name may appear twice anywhere in the calendar (accents and capitalisation are ignored). No category pairing may repeat.
- Ids are consecutive and dates are contiguous: no gaps.

**Accuracy** (checked by people, not code):

- Every item belongs to **exactly one** bin, and it's the one in `answer`. If an item is *also* a member of the other category (Hermione is both a Harry Potter and a Shakespeare character), or even arguably so, leave it out.
- Prefer well-documented, verifiable items. If you can't confirm an item with a reliable source, don't use it.
- "Prescription medications" means US brand names that are prescription-only today. Avoid drugs that have switched to over-the-counter sales (Claritin, Allegra, Zyrtec, Flonase, Nexium 24HR, Prilosec OTC, Voltaren gel, and so on).
- Invented names (at most one per puzzle) must be checked with a web search: not a real product, drug, company, person, Pokémon, or place. Prefer real near-miss decoys over invented ones.
- Every reveal must be true. Avoid statistics, superlatives, and dates unless you are certain of them.

**Fun:**

- At least one `NEITHER` is a **near-miss decoy** from a related but wrong set (a Digimon among Pokémon, a pterosaur among dinosaurs).
- Order from easy to hard, with one easy breather at position 6.
- Reveals are one short, punchy line: a "wait, WHAT?" fact, a joke, or both.
- Keep it friendly: no slurs, tragedies, politics, real religions' current deities, drug-abuse jokes, or mocking real people.

`needsReview: true` marks content that a human hasn't approved yet. It shows a warning banner in dev builds only and doesn't stop a puzzle from going live. Remove it once you've checked the puzzle.

If a day has no puzzle, the game cycles through the existing puzzles by day number and the puzzle number keeps counting up, so the screen is never empty. Players will see repeats, though, so keep the calendar stocked (see [Daily rollover](#daily-rollover-and-the-content-runway)).

## Daily rollover and the content runway

Nothing has to run at midnight. The whole calendar ships with the site, and each browser works out today's puzzle from the current date in `America/Los_Angeles` (`GAME_TIME_ZONE` in `src/lib/date.ts`). So every player, everywhere, gets the next puzzle at the same moment: **12:00 AM Pacific**. That's PST in winter and PDT in summer. A player in London flips at 8 AM, and one in Tokyo at 5 PM.

- The results-screen countdown runs to the next Pacific midnight, including on the 23- and 25-hour days when the clocks change.
- If the tab is left open on the intro or results screen, the game reloads itself within 30 seconds of midnight. A shift that's already in progress is never interrupted; it saves under the day it started on.
- Only the current month's file is downloaded. Each `src/puzzles/YYYY-MM.json` is its own lazily loaded chunk, so future answers aren't sitting in the main bundle. They are still public to anyone who goes looking.

To keep the puzzles coming, `.github/workflows/puzzle-runway.yml` runs `npm run check:runway` every day just after midnight Pacific, and on every change to the puzzle files. It fails, and GitHub emails you, if any file is invalid or fewer than **30 days** of puzzles are scheduled. Add the next month before then. You can run the same check locally:

```bash
npm run check:runway          # validate + require 30 days of puzzles from today (Pacific)
node scripts/validate-puzzles.mjs --runway 60
```

## Deploying

The game is a fully static site: build it, then serve `dist/`.

**Vercel:** import the repo. The framework is detected as Vite (build `npm run build`, output `dist`), and `vercel.json` is included. Or run the CLI with `npx vercel --prod`.

**Netlify:** import the repo. `netlify.toml` sets the build command and publish directory. Or run the CLI with `npx netlify deploy --prod --dir=dist` after `npm run build`.

## How it works (for developers)

```
src/
  App.tsx                 phase machine: intro → sorting → results; header and modals
  components/
    IntroScreen.tsx       today's manifest + Start/Resume shift
    SortingScreen.tsx     timer, keyboard (1/2/3, ←/→/↓), swipe, verdict flow
    PackageCard.tsx       the cardboard box and shipping label
    Stamp.tsx             CLEARED / SEIZED stamp
    ResultsScreen.tsx     score, rank, inspection log, stats, share, countdown
    StatsPanel.tsx        stat tiles + score distribution (shared by results and the modal)
    StatsModal.tsx, SettingsModal.tsx, HowToPlay.tsx, Modal.tsx, ShareButton.tsx
  lib/
    puzzle.ts             Pacific date → puzzle, lazy month loading, fallback, ?date= override
    date.ts               Pacific-time date keys, DST-safe day math, countdown to midnight PT
    scoring.ts            scoring, win threshold, rank titles
    storage.ts            safe localStorage, streak logic, submitResult()
    share.ts              share text + navigator.share / clipboard
    sound.ts              synthesized stamp sound (Web Audio, off by default)
  puzzles/YYYY-MM.json    one file of daily puzzles per month
scripts/validate-puzzles.mjs   content validator + runway check (npm run validate / check:runway)
.github/workflows/puzzle-runway.yml   daily runway check
```

Tests sit next to the code they cover (`*.test.ts` / `*.test.tsx`). Logic tests run in Node. Component and app tests declare `// @vitest-environment jsdom` and use React Testing Library with fake timers, so the 10-second timer, verdict auto-advance, and midnight rollover all run instantly. `src/test/setup.ts` gives every test a fresh in-memory `localStorage` and polyfills `<dialog>` and pointer events for jsdom. `src/test/fixtures.ts` has a fixed sample puzzle, so tests don't depend on real content. `scripts/validate-puzzles.test.ts` covers each content rule using in-memory month files.

Implementation details:

- **Timeouts:** a package left unanswered for 10 seconds counts as wrong. The timer pauses while a dialog is open or the tab is hidden.
- **Locking:** every answer is saved as soon as it's given. Reloading mid-shift resumes at the next package, and reloading after the shift shows the locked results.
- **Stats:** a win is 5 or more correct. The streak counts consecutive days won. A loss resets it to 0, and a missed day breaks it.
- **Accessibility:** every verdict is announced through an `aria-live` region, and focus moves to the reveal and then to the next package. The share grid has a colour-blind palette (🟦/🟧) in Settings. Animations are disabled under `prefers-reduced-motion`.

### Extending later

- **Global stats** ("only 23% of officers caught Agumon"): `submitResult()` in `src/lib/storage.ts` is the single place a finished game is recorded. Post the answers to a backend from there, and fetch percentages for the reveal.
- **Archive / practice mode:** `loadPuzzle(date)` already takes any date, and saved games are keyed per date. An archive is a date picker on top of those.
- **Themed packs:** `loadPuzzle` takes an optional set of month loaders, and `selectPuzzle` takes any puzzle list, so a pack is just another JSON file.