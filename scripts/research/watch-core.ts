import { createHash } from "node:crypto";
import { JOB_KIND_TODAY, type JobKindTodayKind } from "../../client/src/data/jobKindToday";
import { COMPANIES_NOT_JOINED } from "../../client/src/data/companiesNotJoined";
import { US_STATE_NAMES } from "../../client/src/lib/pilotOffers";

export const DEFAULT_SNAPSHOT = "docs/reference/capability-watch.json";
export const DEFAULT_REPORT_DIR = "output/capability-watch";
export const USER_AGENT = "capability-watch";
export const TIMEOUT_MS = 15_000;
export const MAX_BODY_BYTES = 1_500_000;
export const MAX_REDIRECTS = 5;
export const PAUSE_MS = 1_000;
export const LINE_MAX = 300;
export const LINES_MAX = 200;

export const EXIT_UNCHANGED = 0;
export const EXIT_ERROR = 1;
export const EXIT_CHANGED = 2;

// ---------------------------------------------------------------------------------------------------------------------
// Sources

export interface WatchSource {
  url: string;
  company: string;
  kinds: JobKindTodayKind[];
}

/** A cited address as an https URL; a bare host becomes https. Anything not https is refused (null). */
export function httpsUrl(address: string): string | null {
  const trimmed = address.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Every unique public address we already cite: each `JOB_KIND_TODAY` example's source and each not-joined website. */
export function sourcesToWatch(): WatchSource[] {
  const byUrl = new Map<string, WatchSource>();
  const add = (address: string, company: string, kinds: readonly JobKindTodayKind[]) => {
    const url = httpsUrl(address);
    if (!url) return;
    const known = byUrl.get(url);
    if (!known) { byUrl.set(url, { url, company, kinds: [...new Set(kinds)] }); return; }
    for (const kind of kinds) if (!known.kinds.includes(kind)) known.kinds.push(kind);
  };
  for (const [kind, entry] of Object.entries(JOB_KIND_TODAY) as Array<[JobKindTodayKind, (typeof JOB_KIND_TODAY)[JobKindTodayKind]]>) {
    for (const example of entry.examples) add(example.source, example.company, [kind]);
  }
  for (const company of COMPANIES_NOT_JOINED) add(company.website, company.name, company.kinds);
  return [...byUrl.values()].sort((a, b) => a.company.localeCompare(b.company, "en") || a.url.localeCompare(b.url));
}

// ---------------------------------------------------------------------------------------------------------------------
// Text

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };
const BLOCK_TAGS = /<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|td|th|section|article|header|footer|nav|main|aside|blockquote|figcaption|dt|dd|table|form|button|a)\b[^>]*>/gi;

/**
 * The visible text of an HTML page, one block per line. Dependency-free on purpose: the server's `pageText`
 * (`server/utils/companyCheck.ts`) cannot be imported without Firebase, and it collapses the page into one line.
 */
export function pageText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(BLOCK_TAGS, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (match, name: string) => {
      const known = ENTITIES[name.toLowerCase()];
      if (known) return known;
      if (/^#\d+$/.test(name)) return safeCodePoint(Number(name.slice(1)), match);
      if (/^#x[0-9a-f]+$/i.test(name)) return safeCodePoint(parseInt(name.slice(2), 16), match);
      return match;
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n[\s]*/g, "\n")
    .trim();
}

function safeCodePoint(code: number, fallback: string): string {
  try { return String.fromCodePoint(code); } catch { return fallback; }
}

const STATE_NAMES = Object.values(US_STATE_NAMES);
export const STATE_PATTERN = new RegExp(`\\b(?:${STATE_NAMES.map(name => name.replace(/ /g, "\\s+")).join("|")})\\b`);

export const CURRENCY = /[$€£]\s?\d|\b\d[\d,.]*\s?(?:usd|dollars?)\b/i;
const RATE = /\bper\s+(?:robot[- ])?(?:hour|month|pick|item|year)\b|\/\s?(?:hr|hour|mo|month)\b|\bhourly\b/i;
const NUMBER_WITH_UNIT =
  /\d\s*%|\b\d[\d,.]*\s*(?:k\+?|\+)?\s*(?:per\s+hour|an\s+hour|units?|picks?|items?|cases?|boxes|totes|parcels|packages|meals|trays|uptime|hours?|hrs?|months?|minimum|uph|pph)\b/i;
const AVAILABILITY = /\b(?:now\s+available|now\s+serving|deploy\w*|customers?|launch\w*|new)\b/i;

/** True when a line could matter for a saved request: money, a number with a unit, a state, or availability words. */
export function isSignal(line: string): boolean {
  return CURRENCY.test(line) || RATE.test(line) || NUMBER_WITH_UNIT.test(line) || STATE_PATTERN.test(line) || AVAILABILITY.test(line);
}

/** The lines of a page's text likely to matter for a request: trimmed, unique, at most 300 characters and 200 lines. */
export function signalLines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const pieces = text
    .split(/\n+/)
    .flatMap(block => block.split(/(?<=[.!?])\s+(?=["“'(]?[A-Z0-9$])/));
  for (const piece of pieces) {
    const line = piece.replace(/\s+/g, " ").trim().slice(0, LINE_MAX).trim();
    if (line.length < 4 || !/[a-z]/i.test(line) || !isSignal(line) || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
    if (out.length >= LINES_MAX) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Snapshot and comparison

export interface SourceSnapshot {
  /** The date this source was last read (ISO). */
  read?: string;
  /** sha256 of all line hashes, in order. */
  hash: string;
  /** sha256 of each signal line. Never the text. */
  lines: string[];
}

export interface WatchSnapshot {
  version: 1;
  read: string | null;
  sources: Record<string, SourceSnapshot>;
}

export const EMPTY_SNAPSHOT: WatchSnapshot = { version: 1, read: null, sources: {} };

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/** Hashes only: one sha256 per line and one over them all. The companies' text is never stored. */
export function snapshotOf(lines: readonly string[]): { hash: string; lines: string[] } {
  const hashes = lines.map(sha256);
  return { hash: sha256(hashes.join("\n")), lines: hashes };
}

export interface Comparison {
  first: boolean;
  /** The text of lines not in the previous reading, from this fetch. */
  added: string[];
  /** How many lines of the previous reading are gone. */
  removed: number;
}

export function compare(previous: Pick<SourceSnapshot, "lines"> | null | undefined, currentLines: readonly string[]): Comparison {
  if (!previous) return { first: true, added: [], removed: 0 };
  const before = new Set(previous.lines);
  const nowHashes = new Set(currentLines.map(sha256));
  const added = currentLines.filter(line => !before.has(sha256(line)));
  const removed = [...before].filter(hash => !nowHashes.has(hash)).length;
  return { first: false, added, removed };
}

// ---------------------------------------------------------------------------------------------------------------------
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** One public page's text, https only at every hop, with a timeout and a size ceiling. Never throws. */
export async function readPage(url: string, fetchImpl: FetchLike, timeoutMs = TIMEOUT_MS): Promise<{ ok: true; html: string } | { ok: false; reason: string }> {
  const signal = AbortSignal.timeout(timeoutMs);
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!current.startsWith("https://")) return { ok: false, reason: "not an https address" };
      const response = await fetchImpl(current, {
        redirect: "manual", signal, headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location) return { ok: false, reason: `HTTP ${response.status} without a location` };
        const next = new URL(location, current);
        if (next.protocol !== "https:") return { ok: false, reason: "redirected to an address that is not https" };
        current = next.href;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return { ok: false, reason: `HTTP ${response.status}` };
      }
      const type = response.headers.get("content-type") ?? "";
      if (type && !/html|text\/plain/i.test(type)) {
        await response.body?.cancel().catch(() => undefined);
        return { ok: false, reason: "not a web page" };
      }
      return { ok: true, html: await boundedText(response, MAX_BODY_BYTES) };
    }
    return { ok: false, reason: "too many redirects" };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { ok: false, reason: name === "TimeoutError" || name === "AbortError" ? "timed out" : "could not connect" };
  }
}

async function boundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return (await response.text()).slice(0, maxBytes);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = maxBytes - total;
    chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
    total += Math.min(value.byteLength, room);
    if (total >= maxBytes) { await reader.cancel().catch(() => undefined); break; }
  }
  return Buffer.concat(chunks).toString("utf8");
}

// ---------------------------------------------------------------------------------------------------------------------
