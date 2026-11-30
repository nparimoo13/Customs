#!/usr/bin/env node
// Validates src/puzzles/*.json.
//   node scripts/validate-puzzles.mjs                 check every month file
//   node scripts/validate-puzzles.mjs --file <path>   only report problems involving that file
//   node scripts/validate-puzzles.mjs --runway 30     also require a puzzle for each of the next 30 days (Pacific time)
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "src", "puzzles");
const TIME_ZONE = "America/Los_Angeles";
export const LIMITS = { name: 24, reveal: 140, label: 34, shortTitle: 40 };
const BINS = new Set(["A", "B", "NEITHER"]);
const MONTH_FILE = /^\d{4}-\d{2}\.json$/;

export const norm = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const dayNum = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const keyFromDay = (n) => new Date(n * 86_400_000).toISOString().slice(0, 10);

export function pacificToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Check month files given as `[{ name: "2027-01.json", text: "<json>" }]`.
 * Returns `{ errors, count, last }`; an empty `errors` array means the calendar is valid.
 */
export function validatePuzzles(files, { onlyFile = null, runway = 0, today = pacificToday() } = {}) {
  const errors = [];
  const err = (file, msg) => {
    if (!onlyFile || file === onlyFile || file === "*") errors.push(`${file}: ${msg}`);
  };

  const all = [];
  for (const { name: file, text } of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      err(file, `invalid JSON: ${e.message}`);
      continue;
    }
    if (!Array.isArray(data)) {
      err(file, "top level must be an array");
      continue;
    }
    const month = file.slice(0, 7);
    for (const p of data) {
      const where = `#${p?.id ?? "?"} (${p?.date ?? "no date"})`;
      if (!Number.isInteger(p.id)) err(file, `${where} id must be an integer`);
      if (typeof p.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) {
        err(file, `${where} bad date`);
        continue;
      }
      all.push({ file, p });
      if (!p.date.startsWith(month)) err(file, `${where} date is not in ${month}`);
      for (const c of ["categoryA", "categoryB"]) {
        const cat = p[c];
        if (!cat || typeof cat.label !== "string" || !cat.label.trim()) err(file, `${where} ${c}.label missing`);
        else if (cat.label.length > LIMITS.label) err(file, `${where} ${c}.label longer than ${LIMITS.label} chars`);
        if (!cat || typeof cat.emoji !== "string" || !cat.emoji.trim()) err(file, `${where} ${c}.emoji missing`);
      }
      if (p.categoryA?.emoji && p.categoryA.emoji === p.categoryB?.emoji) err(file, `${where} both categories use the same emoji`);
      if (p.shortTitle !== undefined && (typeof p.shortTitle !== "string" || p.shortTitle.length > LIMITS.shortTitle))
        err(file, `${where} shortTitle must be a string of at most ${LIMITS.shortTitle} chars`);
      if (p.needsReview !== undefined && typeof p.needsReview !== "boolean") err(file, `${where} needsReview must be boolean`);
      if (!Array.isArray(p.packages) || p.packages.length !== 7) {
        err(file, `${where} must have exactly 7 packages`);
        continue;
      }
      const counts = { A: 0, B: 0, NEITHER: 0 };
      const seen = new Set();
      for (const [i, k] of p.packages.entries()) {
        const at = `${where} package ${i + 1}`;
        if (typeof k.name !== "string" || !k.name.trim()) err(file, `${at} name missing`);
        else if (k.name.length > LIMITS.name) err(file, `${at} "${k.name}" longer than ${LIMITS.name} chars`);
        if (!BINS.has(k.answer)) err(file, `${at} answer must be A, B or NEITHER`);
        else counts[k.answer]++;
        if (typeof k.reveal !== "string" || !k.reveal.trim()) err(file, `${at} reveal missing`);
        else if (k.reveal.length > LIMITS.reveal) err(file, `${at} reveal longer than ${LIMITS.reveal} chars (${k.reveal.length})`);
        const extra = Object.keys(k).filter((key) => !["name", "answer", "reveal"].includes(key));
        if (extra.length) err(file, `${at} unexpected fields: ${extra.join(", ")}`);
        if (typeof k.name === "string") {
          if (seen.has(norm(k.name))) err(file, `${at} "${k.name}" appears twice in this puzzle`);
          seen.add(norm(k.name));
        }
      }
      if (counts.A < 2 || counts.B < 2 || counts.NEITHER < 2)
        err(file, `${where} needs at least 2 A, 2 B and 2 NEITHER (has ${counts.A}/${counts.B}/${counts.NEITHER})`);
    }
  }

  // ---- cross-file checks ----
  all.sort((a, b) => dayNum(a.p.date) - dayNum(b.p.date));

  const byDate = new Map();
  const byId = new Map();
  const byName = new Map();
  const byPair = new Map();
  for (const { file, p } of all) {
    const where = `#${p.id} (${p.date})`;
    if (byDate.has(p.date)) err(file, `${where} date also used by ${byDate.get(p.date)}`);
    byDate.set(p.date, `${file} #${p.id}`);
    if (byId.has(p.id)) err(file, `${where} id also used by ${byId.get(p.id)}`);
    byId.set(p.id, `${file} ${p.date}`);

    const pair = [p.categoryA?.label, p.categoryB?.label].map((l) => norm(l ?? "")).sort().join("|");
    if (byPair.has(pair)) err(file, `${where} pairing "${p.categoryA?.label} vs ${p.categoryB?.label}" already used by ${byPair.get(pair)}`);
    byPair.set(pair, `${file} #${p.id}`);

    for (const k of Array.isArray(p.packages) ? p.packages : []) {
      if (typeof k?.name !== "string") continue;
      const n = norm(k.name);
      if (byName.has(n)) {
        const prev = byName.get(n);
        err(file, `${where} item "${k.name}" already used in ${prev.file} #${prev.id}`);
        if (onlyFile && prev.file === onlyFile && file !== onlyFile) errors.push(`${prev.file}: item "${k.name}" also used in ${file} #${p.id}`);
      } else byName.set(n, { file, id: p.id });
    }
  }

  for (let i = 1; i < all.length; i++) {
    const prev = all[i - 1].p;
    const cur = all[i].p;
    const gap = dayNum(cur.date) - dayNum(prev.date);
    if (gap > 1) err(all[i].file, `calendar gap: no puzzle between ${prev.date} and ${cur.date}`);
    if (gap === 1 && cur.id !== prev.id + 1) err(all[i].file, `#${cur.id} (${cur.date}) should have id ${prev.id + 1}`);
  }

  if (runway > 0) {
    const missing = [];
    for (let d = 0; d < runway; d++) {
      const key = keyFromDay(dayNum(today) + d);
      if (!byDate.has(key)) missing.push(key);
    }
    if (missing.length) err("*", `runway: no puzzle for ${missing.length} of the next ${runway} days (first missing: ${missing[0]})`);
  }

  return { errors, count: all.length, last: all.at(-1)?.p.date ?? null };
}

export function readPuzzleFiles(dir = DIR) {
  return readdirSync(dir)
    .filter((f) => MONTH_FILE.test(f))
    .map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));
}

function main(args) {
  const onlyFile = args.includes("--file") ? basename(args[args.indexOf("--file") + 1]) : null;
  const runway = args.includes("--runway") ? Number(args[args.indexOf("--runway") + 1]) : 0;
  const files = readPuzzleFiles();
  const { errors, count, last } = validatePuzzles(files, { onlyFile, runway });
  if (errors.length) {
    console.error(`✗ ${errors.length} problem(s):\n` + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`✓ ${count} puzzles in ${files.length} file(s) look valid${last ? `; last scheduled day is ${last}` : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
