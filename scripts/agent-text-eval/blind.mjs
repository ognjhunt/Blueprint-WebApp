#!/usr/bin/env node
// Make blinded judge packets for every scored run.
//   node scripts/agent-text-eval/blind.mjs <runsRoot>
// For each run dir with meta.json, code.diff and probes.json: a random blind id and
// <runsRoot>/_blind/<blindId>/ { task.txt, rubric.json (title, groundTruth, judge only), code.diff, artifacts/ }.
// Writes the private key <runsRoot>/_key.json (blindId -> run id) and <runsRoot>/_blind/order.json (shuffled).
// Runs already in _key.json keep their blind id; the order is reshuffled. Fails if any packet leaks
// a run id, base sha, arm marker, the runs path or a branch name.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, readJson, writeJson, exists, randomHex, shuffle, runDirs, loadRubric, taskDir, loadArms, sh, MAIN_REPO, walkFiles } from "./lib.mjs";

function leakPatterns(runs) {
  const lit = new Set(["/home/user/bp-text-eval", "bp-text-eval", "agent-text-eval"]);
  for (const r of runs) {
    lit.add(r.meta.id);
    if (r.meta.baseSha) { lit.add(r.meta.baseSha); lit.add(r.meta.baseSha.slice(0, 7)); }
    const src = sh("git", ["rev-parse", "--verify", `${r.meta.base}^{commit}`], { cwd: MAIN_REPO, allowFail: true }).stdout.trim();
    if (src) { lit.add(src); lit.add(src.slice(0, 7)); }
  }
  const branches = sh("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes"], { cwd: MAIN_REPO }).stdout
    .split("\n").map((b) => b.replace(/^origin\//, "")).filter((b) => b.includes("/"));
  for (const b of branches) lit.add(b);
  for (const a of Object.values(loadArms().arms)) lit.add(a.label);
  const res = [/"arm"\s*:/i, /\barms?\s+[ABC]\b/, /\barm[-_][ABC]\b/i];
  return { lit: [...lit].filter(Boolean), res };
}

export function blind(runsRoot) {
  const runs = runDirs(runsRoot)
    .filter((d) => ["code.diff", "probes.json"].every((f) => exists(path.join(d, f))))
    .map((d) => ({ dir: d, meta: readJson(path.join(d, "meta.json")) }));
  const keyPath = path.join(runsRoot, "_key.json");
  const key = exists(keyPath) ? readJson(keyPath) : {};
  const byRun = Object.fromEntries(Object.entries(key).map(([b, r]) => [r, b]));
  const blindRoot = path.join(runsRoot, "_blind");
  const { lit, res } = leakPatterns(runs);

  const leaks = [];
  for (const r of runs) {
    let bid = byRun[r.meta.id];
    if (!bid) { do { bid = randomHex(4); } while (key[bid]); key[bid] = r.meta.id; }
    const pdir = path.join(blindRoot, bid);
    fs.rmSync(pdir, { recursive: true, force: true });
    fs.mkdirSync(pdir, { recursive: true });
    const prompt = fs.readFileSync(r.meta.promptFile ?? path.join(taskDir(r.meta.task), "prompt.txt"), "utf8");
    fs.writeFileSync(path.join(pdir, "task.txt"), prompt);
    const rub = loadRubric(r.meta.task);
    writeJson(path.join(pdir, "rubric.json"), { title: rub.title, groundTruth: rub.groundTruth, judge: rub.judge });
    fs.copyFileSync(path.join(r.dir, "code.diff"), path.join(pdir, "code.diff"));
    if (exists(path.join(r.dir, "artifacts"))) fs.cpSync(path.join(r.dir, "artifacts"), path.join(pdir, "artifacts"), { recursive: true });

    for (const rel of walkFiles(pdir)) {
      const text = fs.readFileSync(path.join(pdir, rel), "utf8");
      for (const s of lit) if (text.includes(s)) leaks.push(`${bid}/${rel}: contains ${JSON.stringify(s)}`);
      for (const re of res) { const m = text.match(re); if (m) leaks.push(`${bid}/${rel}: matches ${re} (${JSON.stringify(m[0])})`); }
    }
  }
  if (leaks.length) {
    fs.rmSync(blindRoot, { recursive: true, force: true });
    throw new Error(`leaks found, packets removed:\n${leaks.join("\n")}`);
  }
  writeJson(keyPath, key);
  const order = shuffle(Object.keys(key).filter((b) => exists(path.join(blindRoot, b))));
  writeJson(path.join(blindRoot, "order.json"), order);
  return { packets: order.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  if (!root) die("usage: blind.mjs <runsRoot>");
  try { process.stdout.write(JSON.stringify(blind(path.resolve(root))) + "\n"); } catch (e) { die(e.message); }
}
