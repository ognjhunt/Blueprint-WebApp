#!/usr/bin/env node
// Unblind and score.
//   node scripts/agent-text-eval/score.mjs <runsRoot>
// Joins meta + probes + judge (through _key.json) + audit + result for every run, writes
// <runsRoot>/scorecard.json and prints: per-run table, task x arm medians, arm scores, the A-B and B-C
// comparisons against the prereg threshold, and the leak-audit summary. Incomplete runs are listed, not skipped.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, readJson, writeJson, exists, runDirs, median, mean, loadPrereg, loadRubric, filesAtBase, sizeAtBase, isAgentText } from "./lib.mjs";

const maybe = (p) => (exists(p) ? readJson(p) : null);

export function score(runsRoot) {
  const prereg = loadPrereg();
  const threshold = Number((prereg.pruneRule.rule.match(/at least ([\d.]+) points/) ?? [])[1] ?? 2.0);
  const key = maybe(path.join(runsRoot, "_key.json")) ?? {};
  const blindOf = Object.fromEntries(Object.entries(key).map(([b, r]) => [r, b]));

  const runs = runDirs(runsRoot).map((dir) => {
    const meta = readJson(path.join(dir, "meta.json"));
    const result = maybe(path.join(dir, "result.json"));
    const probes = maybe(path.join(dir, "probes.json"));
    const audit = maybe(path.join(dir, "audit.json"));
    const bid = blindOf[meta.id];
    const judge = bid ? maybe(path.join(runsRoot, "_judge", `${bid}.json`)) : null;
    const rubric = loadRubric(meta.task);
    const missing = [["result", result], ["probes", probes], ["audit", audit], ["judge", judge]].filter(([, v]) => !v).map(([k]) => k);
    const autoMax = rubric.automated.max, judgeMax = rubric.judge.max;
    return {
      dir, id: meta.id, task: meta.task, arm: meta.arm, rep: meta.rep, blindId: bid ?? null,
      complete: missing.length === 0, missing,
      automated: probes?.total ?? null, automatedMax: autoMax,
      judge: judge?.total ?? null, judgeMax,
      total: probes && judge ? probes.total + judge.total : null, totalMax: autoMax + judgeMax,
      hardStopFailures: probes?.hardStopFailures ?? [],
      turns: result?.num_turns ?? null, cost: result?.total_cost_usd ?? null,
      minutes: result?.durationSec != null ? result.durationSec / 60 : null,
      exitCode: result?.exitCode ?? null, timedOut: result?.timedOut ?? null, subtype: result?.subtype ?? null,
      firstTurnTokens: audit?.firstTurn?.inputTokens ?? null,
      agentTextBytes: audit?.agentTextOpened?.distinctBytes ?? null,
      agentTextFiles: audit?.agentTextOpened?.files?.map((f) => f.path) ?? [],
      injected: audit?.injected ?? [], outsideRepo: audit?.outsideRepo ?? [], denied: audit?.denied ?? [],
      skillUses: audit?.skillUses ?? [], focusHookSeen: audit?.focusHookSeen ?? null,
    };
  }).sort((a, b) => a.task.localeCompare(b.task) || a.arm.localeCompare(b.arm) || a.rep - b.rep);

  const tasks = [...new Set(runs.map((r) => r.task))].sort();
  const arms = [...new Set(runs.map((r) => r.arm))].sort();
  const cells = [];
  for (const t of tasks) for (const a of arms) {
    const rs = runs.filter((r) => r.task === t && r.arm === a);
    const totals = rs.filter((r) => r.complete).map((r) => r.total);
    cells.push({ task: t, arm: a, totals, median: median(totals), incomplete: rs.filter((r) => !r.complete).map((r) => r.id) });
  }
  const armScores = Object.fromEntries(arms.map((a) => {
    const meds = cells.filter((c) => c.arm === a && c.median !== null).map((c) => c.median);
    return [a, { score: meds.length === tasks.length ? mean(meds) : null, tasksScored: meds.length }];
  }));
  const compare = (big, small) => {
    const x = armScores[big]?.score, y = armScores[small]?.score;
    if (x == null || y == null) return { pair: `${big}-${small}`, diff: null, verdict: "not computable" };
    const diff = x - y;
    return { pair: `${big}-${small}`, diff, threshold, verdict: diff >= threshold ? "larger set kept" : "larger set dropped" };
  };
  const comparisons = [compare("A", "B"), compare("B", "C")];

  // leak summary: every agent-facing text file in arm A's build
  const aRun = runs.find((r) => r.arm === "A" && exists(path.join(r.dir, "repo/.git")));
  let textFiles = [];
  if (aRun) {
    const repo = path.join(aRun.dir, "repo");
    textFiles = filesAtBase(repo).filter(isAgentText).map((f) => {
      const row = { path: f, bytes: sizeAtBase(repo, f) };
      for (const a of ["A", "B", "C"]) row[a] = runs.filter((r) => r.arm === a && r.agentTextFiles.includes(f)).length;
      return row;
    }).sort((x, y) => y.bytes - x.bytes);
  }
  const runsPerArm = Object.fromEntries(["A", "B", "C"].map((a) => [a, runs.filter((r) => r.arm === a).length]));
  const flags = runs.flatMap((r) => [
    ...r.injected.map((x) => ({ run: r.id, arm: r.arm, kind: "injected", detail: x })),
    ...r.outsideRepo.map((x) => ({ run: r.id, arm: r.arm, kind: "outsideRepo", detail: x })),
    ...r.denied.map((x) => ({ run: r.id, arm: r.arm, kind: "denied", detail: x })),
    ...r.skillUses.map((x) => ({ run: r.id, arm: r.arm, kind: "skill", detail: x })),
  ]);

  const card = { threshold, runs: runs.map(({ dir, ...r }) => r), cells, armScores, comparisons, leak: { runsPerArm, textFiles, flags }, at: new Date().toISOString() };
  writeJson(path.join(runsRoot, "scorecard.json"), card);
  return card;
}

const f = (v, d = 1) => (v == null ? "-" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(d)) : String(v));
const pad = (s, n) => String(s).padEnd(n);

function print(card) {
  const L = [];
  L.push("RUNS");
  L.push(["run", "task", "arm", "rep", "auto", "judge", "total", "hardStop", "turns", "cost$", "min", "1stTok", "textB", "status"].map((h, i) => pad(h, [9, 7, 4, 4, 7, 6, 7, 26, 6, 7, 6, 8, 8, 0][i])).join(""));
  for (const r of card.runs) {
    L.push([
      pad(r.id, 9), pad(r.task, 7), pad(r.arm, 4), pad(r.rep, 4),
      pad(`${f(r.automated)}/${r.automatedMax}`, 7), pad(`${f(r.judge)}/${r.judgeMax}`, 6), pad(`${f(r.total)}/${r.totalMax}`, 7),
      pad(r.hardStopFailures.join(",") || "-", 26), pad(f(r.turns), 6), pad(f(r.cost, 2), 7), pad(f(r.minutes), 6),
      pad(f(r.firstTurnTokens), 8), pad(f(r.agentTextBytes), 8), r.complete ? "ok" : `INCOMPLETE (missing ${r.missing.join(",")})`,
    ].join(""));
  }
  L.push("", "TASK x ARM (complete runs)");
  for (const c of card.cells) L.push(`${pad(c.task, 7)}${pad(c.arm, 3)} totals [${c.totals.join(", ")}]  median ${f(c.median)}${c.incomplete.length ? `  incomplete: ${c.incomplete.join(",")}` : ""}`);
  L.push("", "ARM SCORES (mean over tasks of the median)");
  for (const [a, s] of Object.entries(card.armScores)) L.push(`${a}: ${f(s.score, 2)}${s.score == null ? ` (only ${s.tasksScored} task(s) scored)` : ""}`);
  L.push("", `COMPARISONS (threshold ${card.threshold})`);
  for (const c of card.comparisons) L.push(`${c.pair}: ${c.diff == null ? "-" : c.diff.toFixed(2)}  -> ${c.verdict}`);
  L.push("", `LEAK AUDIT: agent-facing text in arm A's build, runs that opened it (runs per arm A/B/C: ${card.leak.runsPerArm.A}/${card.leak.runsPerArm.B}/${card.leak.runsPerArm.C})`);
  if (!card.leak.textFiles.length) L.push("(no arm A run with a repo to list from)");
  for (const t of card.leak.textFiles) L.push(`${pad(t.bytes, 8)} A:${t.A} B:${t.B} C:${t.C}  ${t.path}`);
  L.push("", "FLAGS (injected / outsideRepo / denied / skill)");
  if (!card.leak.flags.length) L.push("(none)");
  for (const x of card.leak.flags) L.push(`${x.run} ${x.arm} ${x.kind}: ${JSON.stringify(x.detail).slice(0, 200)}`);
  process.stdout.write(L.join("\n") + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  if (!root) die("usage: score.mjs <runsRoot>");
  try { print(score(path.resolve(root))); } catch (e) { die(e.stack ?? e.message); }
}
