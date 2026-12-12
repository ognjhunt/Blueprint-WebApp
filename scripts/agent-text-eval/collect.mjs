#!/usr/bin/env node
// Collect a finished run's changes.
//   node scripts/agent-text-eval/collect.mjs <runDir>
// In <runDir>/repo: `git add -A`, then diff the index against the `base` tag. Writes to <runDir>:
//   full.diff          every change
//   changed-files.txt  name-status
//   code.diff          full.diff without *.md and .claude/ files, git hashes stripped (what the judge sees)
//   docs-touched.json  the *.md / .claude paths changed, with added/removed line counts (reported, not judged)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, git, writeJson, exists } from "./lib.mjs";

export const isDocPath = (p) => p.endsWith(".md") || p.startsWith(".claude/") || p === ".claude";

/** Split a unified diff into per-file sections: [{ path, text }]. */
export function splitDiff(diff) {
  const sections = [];
  for (const chunk of diff.split(/^(?=diff --git )/m)) {
    if (!chunk.startsWith("diff --git ")) continue;
    const m = chunk.match(/^diff --git a\/(.*?) b\/(.*)$/m);
    sections.push({ path: m ? m[2] : "", from: m ? m[1] : "", text: chunk });
  }
  return sections;
}

const HEX_TOKEN = /(^|\s)[0-9a-f]{7,40}(?=\s|$)/g;

/** Drop `index` lines and hex ids from the header lines of a file section; keep paths and hunks. */
export function stripHeader(section) {
  const lines = section.split("\n");
  const out = [];
  let inHunk = false;
  for (const line of lines) {
    if (line.startsWith("@@")) inHunk = true;
    if (!inHunk) {
      if (line.startsWith("index ")) continue;
      out.push(line.replace(HEX_TOKEN, "$1"));
    } else out.push(line);
  }
  return out.join("\n");
}

export function collect(runDir) {
  const repo = path.join(runDir, "repo");
  if (!exists(repo)) throw new Error(`no repo/ in ${runDir}`);
  if (exists(path.join(runDir, "probes.json"))) throw new Error("probes.json exists: probe.mjs already wrote into repo/, collecting now would include probe files");
  git(repo, ["add", "-A"]);
  const common = ["--cached", "--no-color", "--no-ext-diff", "--no-renames", "base"];
  const full = git(repo, ["diff", ...common]);
  fs.writeFileSync(path.join(runDir, "full.diff"), full);
  fs.writeFileSync(path.join(runDir, "changed-files.txt"), git(repo, ["diff", "--name-status", ...common]));

  const code = splitDiff(full)
    .filter((s) => !isDocPath(s.path) && !isDocPath(s.from))
    .map((s) => stripHeader(s.text))
    .join("");
  fs.writeFileSync(path.join(runDir, "code.diff"), code);

  const docs = git(repo, ["diff", "--numstat", ...common])
    .split("\n").filter(Boolean)
    .map((l) => { const [a, r, p] = l.split("\t"); return { path: p, added: a === "-" ? null : Number(a), removed: r === "-" ? null : Number(r) }; })
    .filter((d) => isDocPath(d.path));
  writeJson(path.join(runDir, "docs-touched.json"), docs);
  return { files: splitDiff(full).length, codeBytes: Buffer.byteLength(code), docs: docs.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const runDir = process.argv[2];
  if (!runDir) die("usage: collect.mjs <runDir>");
  try { process.stdout.write(JSON.stringify(collect(path.resolve(runDir))) + "\n"); } catch (e) { die(e.message); }
}
