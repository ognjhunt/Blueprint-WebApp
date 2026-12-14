#!/usr/bin/env node
/**
 * Changes the product's name, its logo's symbol, or both, in one command, and leaves a working, renamed site:
 *
 *   node scripts/brand/set-brand.mjs --name Runlist                  a new name
 *   node scripts/brand/set-brand.mjs --mark hard-hat                 a new symbol (an id in symbols.json beside this file)
 *   node scripts/brand/set-brand.mjs --name Runlist --mark hard-hat  both
 *   node scripts/brand/set-brand.mjs --redate                        neither: new dated image names and a redraw, after a
 *                                                                    change to the letters, a symbol or the renderer that
 *                                                                    changes the share card or the email images
 *
 * Before it changes anything it refuses, and says why, a name the letter table (glyphs.json) cannot draw or the rename
 * cannot find again, and a symbol the sheet does not have. Then it:
 *   1. sets `name` (the old one goes first in `previousNames`) and/or `mark` in client/src/data/brand.ts;
 *   2. gives the share card and the email's two logo images new dated file names (a preview service or a mail client
 *      fetches a new name, not a changed file), in brand.ts and everywhere else that spells them out; the old image
 *      files stay, for pages and emails already sent;
 *   3. renames the product in copy, static files, guides and tests (`rename.mjs --from <old> --to <new> --write`, then
 *      `--check`), keeping what keep.json and keep-rules.mjs hold back;
 *   4. redraws the logo (`drawing.mjs` writes client/src/components/site/brandDrawing.ts, and brandMotion.ts, the home
 *      header's animation, which is drawn for one name and symbol and is off for any other) and every image file
 *      (`render-assets.mjs`);
 *   5. lists what it did not touch and who has to, and says so when the change switched the header's animation off.
 * Local only: it reads and writes files in this checkout and renders in the Playwright Chromium already installed.
 * Review the diff, run the checks, and commit.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { SYMBOLS, currentBrand, markProblem, nameProblem, root } from "./drawing.mjs";
import { motionProblem } from "./motion.mjs";
import { loadKeepRules } from "./keep-rules.mjs";

const BRAND_FILE = "client/src/data/brand.ts";
const args = process.argv.slice(2);
const option = (flag) => { const at = args.indexOf(flag); return at >= 0 ? args[at + 1] : undefined; };
const newName = option("--name");
const newMark = option("--mark");
const redate = args.includes("--redate");
const known = new Set(["--name", "--mark"]);
const stray = args.filter((arg, index) => !known.has(arg) && !known.has(args[index - 1]) && arg !== "--redate");
if ((newName === undefined && newMark === undefined && !redate) || stray.length || args.some((arg, i) => known.has(arg) && (args[i + 1] === undefined || known.has(args[i + 1]) || args[i + 1] === "--redate"))) {
  console.error("Usage: node scripts/brand/set-brand.mjs [--name <NewName>] [--mark <symbol id>] [--redate]");
  console.error(`Symbols: ${Object.keys(SYMBOLS).join(", ")}`);
  process.exit(2);
}

const before = await currentBrand();
const { BRAND } = await import(`${path.join(root, BRAND_FILE)}`);
const name = newName ?? before.name;
const mark = newMark ?? before.mark;

// Refusals: nothing has been written yet.
const problems = [];
if (newName !== undefined) { const problem = nameProblem(newName); if (problem) problems.push(`Not the name ${JSON.stringify(newName)}: ${problem}.`); }
if (newMark !== undefined) { const problem = markProblem(newMark); if (problem) problems.push(`Not the symbol ${JSON.stringify(newMark)}: ${problem}.`); }
if (newName !== undefined && [before.name, ...BRAND.previousNames].some((old) => old !== newName && old.toLowerCase() === newName.toLowerCase())) {
  problems.push(`Not the name ${JSON.stringify(newName)}: it differs from a name the product has had only in its capitals.`);
}
if (problems.length) {
  for (const problem of problems) console.error(problem);
  console.error("Nothing was changed.");
  process.exit(1);
}
const nameChanges = name !== before.name;
const markChanges = mark !== before.mark;
if (!nameChanges && !markChanges && !redate) {
  console.log(`The brand is already "${name}" with the symbol ${mark}. Nothing to do.`);
  process.exit(0);
}

const git = (...gitArgs) => execFileSync("git", gitArgs, { cwd: root, encoding: "utf8" });
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const textOf = (file) => {
  const full = path.join(root, file);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) return undefined;
  const buffer = fs.readFileSync(full);
  return buffer.includes(0) ? undefined : buffer.toString("utf8");
};
const notes = [];
if (git("status", "--porcelain").trim()) notes.push("The checkout had changes before this ran: they are mixed into the diff below.");

// A name that is already a word in what the rename reads: a later rename from it would change those words too.
const { fileKept } = loadKeepRules(root);
if (nameChanges) {
  const word = new RegExp(`(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u");
  const files = tracked.filter((file) => !fileKept(file) && word.test(textOf(file) ?? ""));
  if (files.length) {
    notes.push(`"${name}" was already a word in ${files.length} file(s) (${files.slice(0, 5).join(", ")}${files.length > 5 ? ", ..." : ""}). `
      + `A later rename from "${name}" would change those too: check them before the next one.`);
  }
}

// 1. The brand module.
const brandPath = path.join(root, BRAND_FILE);
let brandSource = fs.readFileSync(brandPath, "utf8");
const setField = (pattern, replacement, what) => {
  if (!pattern.test(brandSource)) throw new Error(`${BRAND_FILE}: could not find ${what}; nothing after this was changed.`);
  brandSource = brandSource.replace(pattern, replacement);
};
if (nameChanges) {
  const previous = [before.name, ...BRAND.previousNames.filter((old) => old !== name && old !== before.name)];
  setField(/^(  name: )"[^"]*",$/m, `$1${JSON.stringify(name)},`, "`name`");
  setField(/^(  previousNames: )\[[^\]]*\],$/m, `$1[${previous.map((old) => JSON.stringify(old)).join(", ")}],`, "`previousNames`");
}
if (markChanges) setField(/^(  mark: )"[^"]*",$/m, `$1${JSON.stringify(mark)},`, "`mark`");

// 2. New dated names for the images a preview service or a mail client keeps: today's date, then b, c ... if taken.
const today = new Date();
const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
const images = { shareImagePath: "og-card", emailMarkPath: "email-mark", emailWordmarkPath: "email-wordmark" };
const publicFile = (webPath) => path.join(root, "client/public", webPath);
let suffix = "";
const dated = (stem) => `/brand/${stem}-${date}${suffix}.png`;
while (Object.entries(images).some(([key, stem]) => dated(stem) === BRAND[key] || fs.existsSync(publicFile(dated(stem))))) {
  suffix = suffix ? String.fromCharCode(suffix.charCodeAt(0) + 1) : "b";
}
const moves = Object.entries(images).map(([key, stem]) => ({ key, from: BRAND[key], to: dated(stem) }));
for (const { key, from, to } of moves) setField(new RegExp(`^(  ${key}: )"${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}",$`, "m"), `$1"${to}",`, `\`${key}\``);
fs.writeFileSync(brandPath, brandSource);
console.log(`${BRAND_FILE}: ${[nameChanges && `name "${before.name}" -> "${name}"`, markChanges && `mark ${before.mark} -> ${mark}`].filter(Boolean).join(", ") || "name and mark as they were"}; `
  + `images ${moves.map(({ to }) => to).join(", ")}.`);

// Every other place that spells an image path out (with or without its leading slash), except what the keep rules hold.
const pathFiles = new Set();
const heldPaths = [];
for (const file of tracked) {
  if (file === BRAND_FILE) continue;
  const text = textOf(file);
  if (text === undefined || !moves.some(({ from }) => text.includes(from.slice(1)))) continue;
  if (fileKept(file)) { heldPaths.push(file); continue; }
  let next = text;
  for (const { from, to } of moves) next = next.split(from.slice(1)).join(to.slice(1));
  fs.writeFileSync(path.join(root, file), next);
  pathFiles.add(file);
}
console.log(`Image paths: updated in ${pathFiles.size} file(s)${pathFiles.size ? ` (${[...pathFiles].join(", ")})` : ""}.`);
if (heldPaths.length) notes.push(`The old image paths stay as written in ${heldPaths.join(", ")} (held back by the keep rules: history or a drawn file).`);

const run = (script, scriptArgs = [], { allowFailure = false } = {}) => {
  try {
    return execFileSync(process.execPath, [path.join(root, "scripts/brand", script), ...scriptArgs], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  } catch (error) {
    if (allowFailure) return error.stdout ?? "";
    throw error;
  }
};

// 3. The rename.
let renameLeft = "";
let keptSummary = [];
if (nameChanges) {
  process.stdout.write(run("rename.mjs", ["--from", before.name, "--to", name, "--write"]));
  const check = run("rename.mjs", ["--from", before.name, "--to", name, "--check", "--kept"], { allowFailure: true });
  renameLeft = check.trim().split("\n").at(-1);
  keptSummary = [...check.matchAll(/^Kept \((\d+)\): (.+)$/gm)].map(([, count, why]) => `${count} x ${why}`);
  console.log(renameLeft);
}

// 4. The drawing and the images.
process.stdout.write(run("drawing.mjs"));
process.stdout.write(run("render-assets.mjs"));

// Other spellings of the old name (lower case, capitals) that the case-sensitive rename leaves: an address or a file
// name (next to a dot, a slash, a hyphen or an @), or a word in code or copy that a person should look at.
let otherCase = [];
if (nameChanges) {
  const anyCase = new RegExp(`(?<![\\p{L}\\p{N}])${before.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
  const buckets = { address: new Map(), word: new Map() };
  for (const file of tracked) {
    if (fileKept(file)) continue;
    const text = textOf(file) ?? "";
    for (const match of text.matchAll(anyCase)) {
      if (match[0] === before.name) continue;
      const around = (text[match.index - 1] ?? "") + (text[match.index + match[0].length] ?? "");
      const bucket = /[./@-]/.test(around) ? buckets.address : buckets.word;
      if (!bucket.has(match[0])) bucket.set(match[0], new Set());
      bucket.get(match[0]).add(file);
    }
  }
  const list = (bucket) => [...bucket].map(([spelling, files]) => `"${spelling}" in ${files.size} file(s): ${[...files].slice(0, 4).join(", ")}${files.size > 4 ? ", ..." : ""}`).join("; ");
  if (buckets.word.size) otherCase.push(`Other spellings of "${before.name}" the case-sensitive rename leaves, to look at: ${list(buckets.word)}.`);
  if (buckets.address.size) otherCase.push(`"${before.name}" in addresses and file names, which move with the address, not the name: ${list(buckets.address)}.`);
}

// 5. What is left for a person.
const changed = git("status", "--porcelain").trim().split("\n").filter(Boolean).length;
const review = "Review the diff (" + changed + " files changed or new), run `npm run check` and `npx vitest run`, and commit. "
  + "Commit the new image files too.";
// A new symbol alone changes only pictures: the name-bound items below do not apply to it.
const forMark = "Outside this repository, the logo is wherever someone uploaded it: the Google sign-in screen's app logo, "
  + "search and social profiles, and anything already printed or sent.";
const forName = [
  "Terms and Privacy pages, and every statement a person agreed to (recording rights, start forms, offers, final terms, "
    + "the optional-updates box ...), keep the name they were agreed under: a new wording is a new version, which the owner "
    + "approves (client/tests/legalPages.pinned.test.ts, client/tests/recordedStatements.guard.test.ts). The legal entity "
    + "(client/src/data/company.ts) does not change with the brand.",
  "Text messages keep the name the carrier registration has (the phrases marked \"text message body\" in "
    + "scripts/brand/keep.json): a new name there means a new carrier registration first, then those phrases.",
  "The sender name of emails: set RESEND_FROM_NAME (and BLUEPRINT_CITY_LAUNCH_FROM_NAME, if set) on the host to the new "
    + "name; the code falls back to BRAND.name only when they are unset.",
  `The site's address and mailboxes stay ${BRAND.origin} and the company's addresses; BRAND.hosts lists `
    + `${BRAND.hosts.join(", ")}. A domain for the new name is bought and pointed by a person, then moved with `
    + "`node scripts/brand/move-origin.mjs` (docs/runbooks/move-the-site-address.md has the steps).",
  "Outside this repository: the Firebase sign-in emails and the Google sign-in screen's app name and logo (consoles), the "
    + "Pipeline and Capture repositories (the shared doctrine blocks in contracts/ are copies of theirs), search and "
    + "social profiles, and anything already printed or sent.",
  "Frozen wording written under the old name since it was adopted (a new recorded statement, a new text message) must "
    + "be in scripts/brand/keep.json before a rename; if a pinned test fails after this, put that text back and add it there.",
];
const left = [review, ...(nameChanges ? forName : [forMark])];
// The header's animation is drawn for one name and symbol (scripts/brand/motion.json): say when this change turned it off.
const motionOff = !motionProblem(before) && motionProblem({ name, mark });
if (motionOff) left.push(`The home page's header animation is off now (client/src/components/site/brandMotion.ts holds none): ${motionOff}. `
  + "The still logo is unchanged by this; an animation for the new name or symbol is a new drawing (motion.json), not a setting.");
if (nameChanges && keptSummary.length) left.push(`The rename kept the old name where the keep rules say (rename.mjs --kept lists each place): ${keptSummary.join("; ")}.`);
left.push(...otherCase);

console.log("\nDone. Not touched, for a person to do:");
for (const line of [...notes, ...left]) console.log(`  - ${line}`);
