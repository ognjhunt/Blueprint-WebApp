#!/usr/bin/env node
/**
 * Renames the product in what people read: copy, comments, static files and tests.
 *
 *   node scripts/brand/rename.mjs --from Blueprint --to Mechlist --check   list every use of the old name left; exit 1 if any
 *   node scripts/brand/rename.mjs --from Blueprint --to Mechlist --write   replace them in place
 *   add --kept to either to list the uses the keep rules hold back, with each rule's reason
 *
 * It replaces the old name as a whole word (case-sensitive: `blueprint`, `BLUEPRINT_*` and `BlueprintCapture` are
 * never touched) in every file git tracks, except what the keep rules hold back. The keep rules are in `keep.json`
 * beside this file, each with its reason, plus three lists read from the repository itself so they stay current:
 *   - the Terms and Privacy page files pinned by digest (`LEGAL_PAGE_DIGESTS` in client/src/lib/legalAcceptance.ts);
 *   - the documents scripts/docs/docs.json does not mark as a guide or runbook (records, legal drafts, designs);
 *   - the shared doctrine blocks (contracts/shared-doctrine.lock.json), which the other repositories hash.
 *
 * For the next name: change `name` and `previousNames` in client/src/data/brand.ts, add frozen wording that names the
 * current name to keep.json, run --write with the current name as --from, review the diff, then run --check. Code that
 * reads `BRAND.name` needs nothing.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const args = process.argv.slice(2);
const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const from = option("--from");
const to = option("--to");
const write = args.includes("--write");
const check = args.includes("--check");
const showKept = args.includes("--kept");
if (!from || !to || write === check) {
  console.error("Usage: node scripts/brand/rename.mjs --from <old name> --to <new name> (--check | --write) [--kept]");
  process.exit(2);
}

const read = file => fs.readFileSync(path.join(root, file), "utf8");
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const globToRegExp = glob => new RegExp(`^${glob.split(/(\*\*\/?|\*|\?)/).map(part =>
  part === "**/" || part === "**" ? ".*" : part === "*" ? "[^/]*" : part === "?" ? "[^/]" : escape(part)).join("")}${glob.endsWith("/") ? "" : "$"}`);

const keep = JSON.parse(read("scripts/brand/keep.json"));
const fileRules = keep.files.map(rule => ({ test: globToRegExp(rule.glob), why: rule.why }));

// The legal pages pinned by digest: not one byte may change.
const legalPages = new Set([...read("client/src/lib/legalAcceptance.ts").matchAll(/"(client\/src\/pages\/[^"]+\.tsx)": \{ version:/g)].map(m => m[1]));
// Documents: only a guide or a runbook is renamed; every other document is a record of what was true when it was written.
const docs = JSON.parse(read("scripts/docs/docs.json")).files;
const docRole = file => {
  const key = Object.keys(docs).filter(k => k === file || (k.endsWith("/") && file.startsWith(k))).sort((a, b) => b.length - a.length)[0];
  if (!key) return undefined;
  return typeof docs[key] === "string" ? docs[key] : docs[key].role;
};
const FROZEN_ROLES = new Set(["record", "legal", "design"]);
// Shared doctrine blocks, hashed by the other repositories.
const doctrine = Object.entries(JSON.parse(read("contracts/shared-doctrine.lock.json")).blocks).map(([block, entry]) => ({ block, file: entry.file }));

function fileKept(file) {
  if (legalPages.has(file)) return "a Terms or Privacy page pinned by digest: the party is named as it was agreed";
  const role = docRole(file);
  if (role && FROZEN_ROLES.has(role)) return `a document with role \`${role}\` in scripts/docs/docs.json: history keeps its words`;
  if (file.startsWith("docs/") && role !== "guide" && role !== "runbook") return "a document under docs/ that is not a guide or runbook: history keeps its words";
  return fileRules.find(rule => rule.test.test(file))?.why;
}

/** Spans of a line held back by a phrase or pattern in keep.json, each with its reason. */
const lineRules = [
  ...keep.phrases.map(rule => ({ regex: new RegExp(escape(rule.text), "g"), why: rule.why })),
  ...keep.patterns.map(rule => ({ regex: new RegExp(rule.regex, "gu"), why: rule.why })),
];
function keptSpans(line) {
  const spans = [];
  for (const rule of lineRules) for (const match of line.matchAll(rule.regex)) spans.push({ start: match.index, end: match.index + match[0].length, why: rule.why });
  return spans;
}

// A whole word: no letter, digit or underscore on either side, but the letter of an escape may come before it (`\b`, `\n`).
const word = new RegExp(`(?:(?<![\\p{L}\\p{N}_])|(?<=\\\\[bnrt]))${escape(from)}(?![\\p{L}\\p{N}_])`, "gu");
const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
const left = [];
const kept = new Map();
const keepOne = (why, where) => { if (!kept.has(why)) kept.set(why, []); kept.get(why).push(where); };
let changedFiles = 0;
let replaced = 0;

for (const file of files) {
  const full = path.join(root, file);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
  const buffer = fs.readFileSync(full);
  if (buffer.includes(0)) continue;
  const text = buffer.toString("utf8");
  if (!word.test(text)) continue;
  word.lastIndex = 0;
  const lines = text.split("\n");
  const whole = fileKept(file);
  if (whole) {
    lines.forEach((line, index) => { if (line.match(word)) keepOne(whole, `${file}:${index + 1}`); });
    continue;
  }
  const blocks = doctrine.filter(entry => entry.file === file).map(entry => ({
    start: lines.indexOf(`<!-- ${entry.block}_START -->`), end: lines.indexOf(`<!-- ${entry.block}_END -->`), block: entry.block }));
  let changed = false;
  const out = lines.map((line, index) => {
    if (!line.match(word)) return line;
    const block = blocks.find(b => index > b.start && index < b.end);
    if (block) { keepOne(`the shared doctrine block ${block.block}, hashed in contracts/shared-doctrine.lock.json`, `${file}:${index + 1}`); return line; }
    const spans = keptSpans(line);
    return line.replace(word, (match, offset) => {
      const span = spans.find(s => offset >= s.start && offset + match.length <= s.end);
      if (span) { keepOne(span.why, `${file}:${index + 1}`); return match; }
      if (check) left.push(`${file}:${index + 1}: ${line.trim().slice(0, 200)}`);
      changed = true;
      replaced += 1;
      return to;
    });
  });
  if (changed && write) {
    fs.writeFileSync(full, out.join("\n"));
    changedFiles += 1;
  }
}

if (showKept) {
  for (const [why, where] of kept) {
    console.log(`\nKept (${where.length}): ${why}`);
    for (const place of where) console.log(`  ${place}`);
  }
  console.log("");
}
if (write) console.log(`Replaced ${replaced} uses of "${from}" with "${to}" in ${changedFiles} files.`);
if (check) {
  for (const line of left) console.log(line);
  console.log(left.length ? `${left.length} uses of "${from}" left outside the keep rules.` : `No use of "${from}" left outside the keep rules.`);
  process.exit(left.length ? 1 : 0);
}
