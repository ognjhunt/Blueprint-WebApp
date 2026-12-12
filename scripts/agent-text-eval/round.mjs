#!/usr/bin/env node
// One round: the arms of one task and replicate run side by side, then collect, audit and probe each.
//   node scripts/agent-text-eval/round.mjs --task t1|t2 --rep <n> [--arms A,B,C]
//        [--runs-root ...] [--base ...] [--model ...] [--effort ...] [--timeout-min ...] [--budget-usd ...] [--prompt-file ...]
// Prints one line per run (run id, exit, minutes, cost) in random order, never the arm or a score.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, die, runGroup, shuffle, HARNESS_DIR } from "./lib.mjs";
import { collect } from "./collect.mjs";
import { audit } from "./audit.mjs";
import { probe } from "./probe.mjs";

const PASS = ["runs-root", "base", "model", "effort", "timeout-min", "budget-usd", "prompt-file"];

async function main() {
  const a = parseArgs();
  if (!a.task || a.rep === undefined) die("usage: round.mjs --task <t> --rep <n> [--arms A,B,C] [...]");
  const arms = String(a.arms ?? "A,B,C").split(",");
  const extra = PASS.flatMap((k) => (a[k] !== undefined ? [`--${k}`, String(a[k])] : []));
  const started = await Promise.all(arms.map((arm) =>
    runGroup("node", [path.join(HARNESS_DIR, "run.mjs"), "--task", a.task, "--arm", arm, "--rep", String(a.rep), ...extra], { env: process.env })));

  const lines = [];
  for (const r of shuffle(started)) {
    const last = r.stdout.trim().split("\n").at(-1) ?? "";
    let info;
    try { info = JSON.parse(last); } catch { lines.push(`run failed to start: ${r.stderr.slice(-400)}`); continue; }
    let post = "collected, audited, probed";
    try {
      collect(info.runDir);
      audit(info.runDir);
      await probe(info.runDir); // scores stay in probes.json; not printed here
    } catch (e) { post = `post-run error: ${e.message.split("\n")[0]}`; }
    lines.push(`${info.id}  exit ${info.exitCode}${info.timedOut ? " TIMEOUT" : ""}  ${(info.durationSec / 60).toFixed(1)} min  $${info.cost?.toFixed(2) ?? "-"}  ${post}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => die(e.stack ?? e.message));
