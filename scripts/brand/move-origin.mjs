#!/usr/bin/env node
/**
 * Move the address the site calls its own (`BRAND.origin` in client/src/data/brand.ts) to a new one, with every literal
 * copy of the old address that has to follow it.
 *
 *   node scripts/brand/move-origin.mjs --to https://fullshift.com --check   # list what would change; exit 1 if anything would
 *   node scripts/brand/move-origin.mjs --to https://fullshift.com --write   # change it
 *
 * Optional: `--from <origin>` (default: the current `BRAND.origin`), `--root <dir>` (default: this repository).
 *
 * Run it only once the new address serves the site (docs/runbooks/move-the-site-address.md has the steps before and
 * after): links in emails, canonical URLs and the deploy check all follow `BRAND.origin`. It changes files only; it
 * makes no network request. The new host must already be in `BRAND.hosts`, so the site answers on it before links
 * point there.
 *
 * What moves: in every file git tracks, the old origin written out (`https://<old>`, `https://www.<old>`, or inside a
 * test's regular expression as `https:\/\/<old>`) and the old host shown with a path (`<old>/jobs/...`), except where
 * a rule in `KEEP` below says otherwise. In brand.ts only the `origin:` line moves. Every rule has its reason beside
 * it; change the list, not the code, when a rule changes.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BRAND_FILE = "client/src/data/brand.ts";
const DOCS_REGISTRY = "scripts/docs/docs.json";

/**
 * What stays on the old address. `path` rules match a file (a RegExp on its repository path, or a function of the file
 * and its docs role); `line` rules match one line of a file that otherwise moves.
 */
export const KEEP = [
  { path: /^client\/src\/pages\/(Terms|Privacy)[A-Za-z]*\.tsx$/,
    why: "The 29 Terms and Privacy pages are pinned byte for byte (client/tests/legalPages.pinned.test.ts) and say "
      + "the address in the words people agreed to. Only a new version the owner approves changes them." },
  { path: (file, role) => file === "docs/decisions/owner-decisions.md" || ["record", "legal", "design"].includes(role ?? ""),
    why: "Owner decisions, dated records, legal text and design docs say what was true when written." },
  { path: /^docs\/qa\//,
    why: "QA evidence (screenshots, browser proofs) records what a past run saw." },
  { path: /^contracts\//,
    why: "Contract schema `$id`s are identifiers, not links; other repositories match them exactly." },
  { path: /^scripts\/agent-text-eval\//,
    why: "Frozen evaluation tasks run against a fixed past commit." },
  { path: /^cors\.json$/,
    why: "The storage bucket's CORS file already lists every host in BRAND.hosts, old and new." },
  { path: /^docs\/runbooks\/move-the-site-address\.md$/,
    why: "The move's own runbook names the old address and the new on purpose." },
  { path: /^scripts\/brand\/move-origin(\.test)?\.(mjs|ts)$|^client\/tests\/lib\/firebaseAuthDomain\.test\.ts$/,
    why: "This command, its test, and the sign-in test name both sides of the move on purpose." },
  { line: /"\$id"\s*:/,
    why: "A schema `$id` is an identifier, wherever it is written." },
  { line: (text, move) => text.includes(move.toHost) || text.includes(move.toHost.replace(/\./g, "\\.")),
    why: "A line that already names the new host lists every host (BRAND.hosts, CORS defaults, a test of both)." },
  { text: "an email address (`hello@<old>`)",
    why: "Mailboxes move separately, after the new domain is verified at the mail provider." },
  { text: "another host under the old domain (`paperclip.<old>`, `*.<old>`)",
    why: "Those are other services (paperclip is the control plane), not this site." },
  { text: "the bare old host with no path (`<old>`)",
    why: "It names the domain itself: its DNS zone, mail domain, legal wording, or a host the site still answers on." },
];

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bareHost = (origin) => new URL(origin).hostname.replace(/^www\./, "");

/** A host as a regular-expression literal writes it: `tryblueprint\.io`. */
const asRegexLiteral = (host) => host.replace(/\./g, "\\.");

/** The patterns that move, built from the old host. Email addresses and other subdomains never match. */
function patterns(fromHost) {
  const host = escape(fromHost);
  const slash = escape("\\/");
  return {
    // `https://<old>` or `https://www.<old>`, not followed by more host (`https://<old>.evil.example`).
    origin: new RegExp(`https://(www\\.)?${host}(?![\\w-]|\\.[A-Za-z0-9])`, "g"),
    // `<old>/path` or `www.<old>/path` shown to a person: not after `@`, `/`, `.` or a word character.
    shown: new RegExp(`(?<![@/.\\w-])(www\\.)?${host}(?=/)`, "g"),
    // The origin inside a test's regular expression: `https:\/\/tryblueprint\.io` (the dots' `\` may be missing).
    escaped: new RegExp(`https:${slash}${slash}(www\\\\?\\.)?${fromHost.split(".").map(escape).join("\\\\?\\.")}`
      + `(?![\\w-]|\\\\?\\.[A-Za-z0-9])`, "g"),
  };
}

export function readBrandOrigin(root) {
  const text = readFileSync(path.join(root, BRAND_FILE), "utf8");
  const match = text.match(/^\s*origin:\s*"([^"]+)"/m);
  if (!match) throw new Error(`${BRAND_FILE} has no \`origin: "..."\` line.`);
  return { text, origin: match[1] };
}

export function readBrandHosts(text) {
  const match = text.match(/^\s*hosts:\s*\[([^\]]*)\]/m);
  return match ? [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
}

function docsRoleLookup(root) {
  let files = {};
  try { files = JSON.parse(readFileSync(path.join(root, DOCS_REGISTRY), "utf8")).files ?? {}; } catch { /* no registry */ }
  const roleOf = (entry) => (typeof entry === "string" ? entry : entry?.role);
  const prefixes = Object.keys(files).filter((key) => key.endsWith("/")).sort((a, b) => b.length - a.length);
  return (file) => {
    if (Object.hasOwn(files, file)) return roleOf(files[file]);
    const prefix = prefixes.find((p) => file.startsWith(p));
    return prefix ? roleOf(files[prefix]) : undefined;
  };
}

/** Why a file stays as it is, or null when it moves. */
export function fileKept(file, role) {
  for (const rule of KEEP) {
    if (!rule.path) continue;
    if (typeof rule.path === "function" ? rule.path(file, role) : rule.path.test(file)) return rule.why;
  }
  return null;
}

function lineKept(text, move) {
  return KEEP.some((rule) => rule.line && (typeof rule.line === "function" ? rule.line(text, move) : rule.line.test(text)));
}

/** One file's text after the move, and how many places changed. */
export function moveText(file, text, move) {
  const { origin, shown, escaped } = patterns(move.fromHost);
  let count = 0;
  const lines = text.split("\n").map((line) => {
    if (lineKept(line, move)) return line;
    if (file === BRAND_FILE && !/^\s*origin:\s*"/.test(line)) return line;
    return line
      .replace(origin, (_m, www) => { count += 1; return `https://${www ? "www." : ""}${move.toHost}`; })
      .replace(shown, (_m, www) => { count += 1; return `${www ? "www." : ""}${move.toHost}`; })
      .replace(escaped, (_m, www) => { count += 1; return `https:\\/\\/${www ? "www\\." : ""}${asRegexLiteral(move.toHost)}`; });
  });
  return { text: lines.join("\n"), count };
}

function trackedFiles(root) {
  return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0").filter(Boolean);
}

/** Every change the move makes, and every file that names the old host but stays, with the reason. */
export function planMove({ root, to, from, files = trackedFiles(root) }) {
  const brand = readBrandOrigin(root);
  const fromOrigin = from ?? brand.origin;
  const toUrl = new URL(to);
  if (toUrl.protocol !== "https:" || toUrl.pathname !== "/" || toUrl.search || toUrl.hash || toUrl.port || toUrl.username) {
    throw new Error(`--to must be an https origin with nothing after the host, like https://fullshift.com (got ${to}).`);
  }
  const toOrigin = toUrl.origin;
  const hosts = readBrandHosts(brand.text);
  if (!hosts.includes(toUrl.hostname)) {
    throw new Error(`${toUrl.hostname} is not in BRAND.hosts (${hosts.join(", ")}). First do step 1 of `
      + "docs/runbooks/move-the-site-address.md: once the owner holds the domain, add its two hosts to BRAND.hosts and "
      + "its two origins to cors.json, run the checks and deploy, so the site answers on it before links point there. "
      + "Then run this again.");
  }
  const move = { fromHost: bareHost(fromOrigin), toHost: toUrl.hostname, toOrigin };
  const roleOf = docsRoleLookup(root);
  const changes = [];
  const kept = [];
  if (fromOrigin === toOrigin) return { move, changes, kept };
  for (const file of files) {
    let text;
    try { text = readFileSync(path.join(root, file), "utf8"); } catch { continue; }
    if (text.includes("\0") || !(text.includes(move.fromHost) || text.includes(asRegexLiteral(move.fromHost)))) continue;
    const why = fileKept(file, roleOf(file));
    if (why) { kept.push({ file, why }); continue; }
    const next = moveText(file, text, move);
    if (next.count) changes.push({ file, count: next.count, text: next.text });
  }
  return { move, changes, kept };
}

function parseArgs(argv) {
  const args = { mode: null, to: null, from: undefined, root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..") };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check" || arg === "--write") args.mode = arg.slice(2);
    else if (arg === "--to") args.to = argv[++i];
    else if (arg === "--from") args.from = argv[++i];
    else if (arg === "--root") args.root = path.resolve(argv[++i]);
    else throw new Error(`Unknown argument ${arg}. Usage: node scripts/brand/move-origin.mjs --to https://fullshift.com --check|--write`);
  }
  if (!args.to || !args.mode) throw new Error("Usage: node scripts/brand/move-origin.mjs --to https://fullshift.com --check|--write");
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const { move, changes, kept } = planMove(args);
  const verb = args.mode === "write" ? "Changed" : "Would change";
  if (!changes.length) console.log(`Nothing to change: BRAND.origin and its copies already point at ${move.toOrigin}.`);
  for (const change of changes) {
    if (args.mode === "write") writeFileSync(path.join(args.root, change.file), change.text);
    console.log(`${verb} ${change.file} (${change.count})`);
  }
  const byReason = new Map();
  for (const { file, why } of kept) byReason.set(why, [...(byReason.get(why) ?? []), file]);
  if (byReason.size) console.log(`\nLeft on ${move.fromHost}:`);
  for (const [why, files] of byReason) console.log(`- ${files.length} file(s): ${why}`);
  console.log("\nAlso left: every email address, other hosts under the old domain, the bare host without a path, "
    + "and BRAND.hosts.");
  if (changes.length) {
    console.log(`\n${verb} ${changes.length} file(s). After writing, redraw the host on the preview card with `
      + "node scripts/brand/set-brand.mjs --redate. Then run npm run check, the tests, and the steps after the switch in "
      + "docs/runbooks/move-the-site-address.md.");
  }
  if (args.mode === "check" && changes.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 2; }
}
