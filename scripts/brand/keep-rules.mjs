/**
 * The keep rules of the brand tools: which files, and which spans of a line, keep a name as written when the product is
 * renamed (`rename.mjs`) or its dated image paths move (`set-brand.mjs`). The rules are `keep.json` beside this file, each
 * with its reason, plus three lists read from the repository itself so they stay current: the Terms and Privacy page files
 * pinned by digest, the documents scripts/docs/docs.json does not mark as a guide or runbook, and the shared doctrine
 * blocks the other repositories hash.
 */
import fs from "node:fs";
import path from "node:path";

export function loadKeepRules(root) {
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

  return { escape, fileKept, keptSpans, doctrine, keep };
}
