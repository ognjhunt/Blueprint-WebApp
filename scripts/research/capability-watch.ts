/**
 * Weekly watch of the public company pages Fullshift already cites, for staff who answer private task-update requests.
 *
 * Why: customers can privately ask to be emailed when robots become able to do their task (cheaper, faster, a step
 * proven, available in their state). Staff review each request and approve each email one at a time (owner,
 * 2026-12-16, docs/decisions/owner-decisions.md). This script tells staff when a cited page changed and where in Admin
 * to look. It decides nothing.
 *
 * What it touches: it fetches the public pages listed in `client/src/data/jobKindToday.ts` and
 * `client/src/data/companiesNotJoined.ts` (both derived from `docs/reference/ai-robot-deployment-companies.md`), writes
 * a local Markdown report and, with `--write`, a snapshot. It never reads a request, never writes to the database,
 * never sends mail and calls no model. The snapshot holds hashes only, never a company's text.
 *
 * Usage: npm run research:watch -- [--snapshot <path>] [--report <path>] [--write] [--json]
 * Exit: 0 nothing changed (a first reading is not a change), 2 at least one source changed, 1 a real error (bad
 * arguments, an unreadable snapshot, or every source unreachable).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { BARRIERS, type Barrier } from "../../client/src/lib/taskUpdates";
import { jobKindLabel } from "../../client/src/lib/companyProfiles";
import type { JobKindTodayKind } from "../../client/src/data/jobKindToday";
export * from "./watch-core";
import { STATE_PATTERN, CURRENCY, DEFAULT_SNAPSHOT, DEFAULT_REPORT_DIR, EMPTY_SNAPSHOT, PAUSE_MS, EXIT_ERROR, EXIT_CHANGED, EXIT_UNCHANGED,
  type WatchSource, type WatchSnapshot, type FetchLike, type Comparison, readPage, compare, snapshotOf, signalLines, pageText, sourcesToWatch } from "./watch-core";

// Suggestions

const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
const UNIT_WORDS = /\d[\d,.]*\s*(?:k\s*)?(?:units?|picks?|items?|cases?|boxes|totes|parcels|packages|meals|trays|pallets|loads|garments|towels|rooms)\b/i;
const PER_HOUR = /\b(?:per|an|a|each|every)\s+hour\b|\/\s?h(?:ou)?r\b/i;
const STEP_WORDS =
  /\b(?:pick\w*|pack\w*|fold\w*|palletiz\w*|depalletiz\w*|sort\w*|load\w*|unload\w*|tend\w*|clean\w*|portion\w*|kit\w*|carr\w*|mov\w*|stack\w*|bag\w*|assembl\w*|inspect\w*|weld\w*|restock\w*|serv\w*)\b/i;

/** Which saved-request conditions (`BARRIERS` keys) an added line could bear on. Deterministic keyword rules. */
export function suggest(line: string): Barrier[] {
  const out: Barrier[] = [];
  if (CURRENCY.test(line) || /\bpric(?:e|es|ing)\b|\brates?\b|\bper\s+robot[- ]hour\b|\bhourly\b/i.test(line)) out.push("price");
  if (/\b(?:uph|pph|throughput)\b/i.test(line) || (UNIT_WORDS.test(line) && PER_HOUR.test(line))) out.push("pace");
  if (/\b(?:minimum|at\s+least|commitment|contract|term)\b/i.test(line) && /\b(?:hours?|hrs?|months?|years?)\b/i.test(line)) out.push("minimum");
  if (STATE_PATTERN.test(line) || /\b(?:now\s+serving|available\s+in|expand\w*\s+(?:to|into)|nationwide|across\s+the\s+(?:us|u\.s\.|united\s+states))\b/i.test(line))
    out.push("coverage");
  if (/\b(?:uptime|downtime|reliab\w*|success\s+rate|mean\s+time\s+between)\b/i.test(line)) out.push("reliability");
  if (new RegExp(`\\b(?:now\\s+available|available\\s+now|available\\s+(?:from|starting)|shipping|ships|launch\\w*|coming|pre-?order\\w*|waitlist|q[1-4]|20\\d\\d|${MONTHS})\\b`, "i").test(line))
    out.push("timing");
  if (out.length) return out;
  return STEP_WORDS.test(line) ? ["step"] : ["other"];
}

// ---------------------------------------------------------------------------------------------------------------------
// Report

export type SourceResult =
  | { source: WatchSource; ok: true; read: string; lines: string[]; comparison: Comparison }
  | { source: WatchSource; ok: false; read: string; reason: string };

export const CHECKLIST = [
  "Record for each change: source date, service area, task, units, run length, staffing, price basis, and what changed.",
  "A demonstration is not a local opening. Only say a company serves a state when its own page says so.",
  "Before any price message: verify the terms yourself and compare a full total for the customer's hours, not a rate alone.",
  "Update docs/reference/ai-robot-deployment-companies.md first, then the data files that are checked against it.",
  "Every email is previewed and approved one at a time in Admin. Nothing in this report sends anything.",
] as const;

/** Where in Admin to look for requests a change could bear on. */
export function adminFilterLine(kind: JobKindTodayKind, barrier: Barrier): string {
  return `Admin → Jobs → Private requests: Work = ${jobKindLabel(kind)}, Condition = ${BARRIERS[barrier]}`;
}

/** Page text is a stranger's: escape Markdown and HTML so a line can only ever show as text. */
export function quoteText(line: string): string {
  return line
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/([\\`*_{}[\]()#+!|~-])/g, "\\$1");
}

export const isChanged = (result: SourceResult) =>
  result.ok && !result.comparison.first && (result.comparison.added.length > 0 || result.comparison.removed > 0);

export function report(results: readonly SourceResult[], date: string): string {
  const changed = results.filter(isChanged) as Array<Extract<SourceResult, { ok: true }>>;
  const first = results.filter(r => r.ok && r.comparison.first) as Array<Extract<SourceResult, { ok: true }>>;
  const unchanged = results.filter(r => r.ok && !r.comparison.first && !isChanged(r)) as Array<Extract<SourceResult, { ok: true }>>;
  const unreachable = results.filter(r => !r.ok) as Array<Extract<SourceResult, { ok: false }>>;
  const out: string[] = [
    `# Capability watch, ${date}`,
    "",
    "The public company pages Fullshift already cites, read once each. Quoted lines are the companies' own words as read; "
      + "check each on the page before you use it.",
    "",
    `Changed: ${changed.length}. First reading: ${first.length}. No change: ${unchanged.length}. Could not read: ${unreachable.length}.`,
    "",
    "## Changed",
    "",
  ];
  if (!changed.length) out.push("Nothing changed since the last reading.", "");
  for (const result of changed) {
    const { source, comparison } = result;
    out.push(
      `### ${quoteText(source.company)}`,
      "",
      `- Address: ${source.url}`,
      `- Date read: ${result.read}`,
      `- Listed for: ${source.kinds.map(kind => jobKindLabel(kind)).join(", ")}`,
      `- Lines gone since the last reading: ${comparison.removed}`,
      "",
    );
    if (comparison.added.length) {
      out.push("New lines on the page:", "");
      for (const line of comparison.added) out.push(`> ${quoteText(line)}`, ">");
      if (out[out.length - 1] === ">") out.pop();
      out.push("");
    } else {
      out.push("No new lines; only lines gone.", "");
    }
    const barriers = [...new Set(comparison.added.flatMap(suggest))];
    if (barriers.length) {
      out.push("Where to look:", "");
      for (const kind of source.kinds) for (const barrier of barriers) out.push(`- ${adminFilterLine(kind, barrier)}`);
      out.push("");
    }
  }
  if (first.length) {
    out.push("## First reading", "", "Read for the first time. Nothing to compare yet, so nothing is reported as a change.", "");
    for (const result of first) out.push(`- ${quoteText(result.source.company)}: ${result.source.url} (${result.lines.length} lines kept)`);
    out.push("");
  }
  if (unchanged.length) {
    out.push("## No change", "");
    for (const result of unchanged) out.push(`- ${quoteText(result.source.company)}: ${result.source.url}`);
    out.push("");
  }
  if (unreachable.length) {
    out.push("## Could not read", "", "Not a change. Try the address by hand; if it moved, update the reference list.", "");
    for (const result of unreachable) out.push(`- ${quoteText(result.source.company)}: ${result.source.url} (${quoteText(result.reason)})`);
    out.push("");
  }
  out.push("## Before you act", "", ...CHECKLIST.map(item => `- ${item}`), "");
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------------------------------
// Fetching

// Command line

export interface Options { snapshot: string; report: string | null; write: boolean; json: boolean }

export function parseArgs(argv: readonly string[]): Options | { error: string } {
  const options: Options = { snapshot: DEFAULT_SNAPSHOT, report: null, write: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write") options.write = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--snapshot" || arg === "--report") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) return { error: `${arg} needs a path` };
      if (arg === "--snapshot") options.snapshot = value; else options.report = value;
      i += 1;
    } else return { error: `unknown argument ${arg}` };
  }
  return options;
}

export function loadSnapshot(file: string): WatchSnapshot {
  if (!existsSync(file)) return { ...EMPTY_SNAPSHOT, sources: {} };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as WatchSnapshot;
  if (parsed?.version !== 1 || typeof parsed.sources !== "object" || parsed.sources === null) throw new Error(`${file} is not a version 1 snapshot`);
  return parsed;
}

export interface MainDeps {
  fetch?: FetchLike;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  error?: (line: string) => void;
  cwd?: string;
  sources?: WatchSource[];
}

export async function main(argv: readonly string[] = process.argv.slice(2), deps: MainDeps = {}): Promise<number> {
  const log = deps.log ?? (line => console.log(line));
  const error = deps.error ?? (line => console.error(line));
  const cwd = deps.cwd ?? process.cwd();
  const fetchImpl = deps.fetch ?? ((input, init) => fetch(input, init));
  const sleep = deps.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const parsed = parseArgs(argv);
  if ("error" in parsed) {
    error(`capability-watch: ${parsed.error}. Usage: --snapshot <path> --report <path> --write --json`);
    return EXIT_ERROR;
  }
  const date = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
  const snapshotPath = path.resolve(cwd, parsed.snapshot);
  const reportPath = path.resolve(cwd, parsed.report ?? path.join(DEFAULT_REPORT_DIR, `${date}.md`));

  let previous: WatchSnapshot;
  try { previous = loadSnapshot(snapshotPath); } catch (err) {
    error(`capability-watch: cannot read the snapshot: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT_ERROR;
  }

  const sources = deps.sources ?? sourcesToWatch();
  const results: SourceResult[] = [];
  for (const [index, source] of sources.entries()) {
    if (index > 0) await sleep(PAUSE_MS);
    const page = await readPage(source.url, fetchImpl);
    if (!page.ok) { results.push({ source, ok: false, read: date, reason: page.reason }); continue; }
    const lines = signalLines(pageText(page.html));
    results.push({ source, ok: true, read: date, lines, comparison: compare(previous.sources[source.url], lines) });
  }

  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, report(results, date));

  const reachable = results.filter(r => r.ok) as Array<Extract<SourceResult, { ok: true }>>;
  if (parsed.write && reachable.length) {
    const next: WatchSnapshot = { version: 1, read: date, sources: {} };
    for (const source of sources) {
      const result = reachable.find(r => r.source.url === source.url);
      if (result) next.sources[source.url] = { read: date, ...snapshotOf(result.lines) };
      else if (previous.sources[source.url]) next.sources[source.url] = previous.sources[source.url];
    }
    mkdirSync(path.dirname(snapshotPath), { recursive: true });
    writeFileSync(snapshotPath, `${JSON.stringify(next, null, 2)}\n`);
  }

  const changed = results.filter(isChanged);
  if (parsed.json) {
    log(JSON.stringify({
      date, report: path.relative(cwd, reportPath), snapshotWritten: parsed.write && reachable.length > 0,
      changed: changed.map(r => ({ url: r.source.url, company: r.source.company,
        added: r.ok ? r.comparison.added.length : 0, removed: r.ok ? r.comparison.removed : 0 })),
      firstReading: reachable.filter(r => r.comparison.first).map(r => r.source.url),
      unchanged: reachable.filter(r => !r.comparison.first && !isChanged(r)).map(r => r.source.url),
      couldNotRead: results.filter(r => !r.ok).map(r => ({ url: r.source.url, reason: r.ok ? "" : r.reason })),
    }));
  } else {
    log(`capability-watch: ${sources.length} sources, ${changed.length} changed, ${sources.length - reachable.length} could not be read. Report: ${path.relative(cwd, reportPath)}`);
  }

  if (sources.length && !reachable.length) {
    error("capability-watch: no source could be read.");
    return EXIT_ERROR;
  }
  return changed.length ? EXIT_CHANGED : EXIT_UNCHANGED;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => process.exit(code), err => {
    console.error(`capability-watch: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(EXIT_ERROR);
  });
}
