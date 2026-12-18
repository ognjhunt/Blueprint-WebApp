// Offline. First produce a model-blind review sheet, then join it to the same run.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { JobAdvice } from "../../client/src/lib/jobAdvice";
import { comparison, type Candidate, prepare, reviewMisses } from "./job-advice-benchmark";
import { casesFor } from "./job-advice-cases";

type Row = { suite?: string; group: string; id: string; model: Candidate; ms: number; calls: { usd: number | null; status?: number }[]; advice?: JobAdvice; error?: string };
type Grade = { key: string; accurate: boolean | null; useful: boolean | null };
const read = (path: string) => readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line));
const rows: Row[] = read(process.argv[2]);
const group = rows[0].group;
const suite = rows[0].suite ?? "full";
const scenarios = casesFor(suite);
const { candidates, effort } = comparison(group);
const key = (r: Row) => createHash("sha256").update(JSON.stringify(r)).digest("hex").slice(0, 12);
const expected = new Set(scenarios.flatMap(s => candidates.map(m => s.id + "/" + m)));
for (const r of rows) {
  if ((r.suite ?? "full") !== suite || r.group !== group || !expected.delete(r.id + "/" + r.model) || !Number.isFinite(r.ms) || !!r.advice === !!r.error)
    throw new Error("Invalid or duplicate row");
}
if (expected.size) throw new Error("Incomplete run");
const delivered = rows.filter(r => r.advice).sort((a, b) => key(a).localeCompare(key(b)));
if (process.argv[3] === "--metrics") {
  // Exact labels are a regression signal. Do not conflate them with usefulness.
  for (const model of candidates) {
    const arm = rows.filter(r => r.model === model);
    const reference = (r: Row) => scenarios.find(s => s.id === r.id)!;
    const misses = arm.map(r => ({ id: r.id, missed: reviewMisses(reference(r), r.advice) }));
    const long = misses.filter(r => scenarios.find(s => s.id === r.id)!.words.length > 5000);
    const locationCases = arm.filter(r => reference(r).siteState !== undefined);
    const times = arm.map(r => r.ms).sort((a, b) => a - b);
    const calls = arm.flatMap(r => r.calls);
    console.log(JSON.stringify({ suite, model, effort, attempts: arm.length,
      delivered: arm.filter(r => r.advice).length, consultations: arm.filter(r => r.advice?.focus && r.advice.approach && r.advice.limitation && r.advice.match).length,
      rateLimited: arm.filter(r => r.calls.some(c => c.status === 429)).length,
      timeouts: arm.filter(r => r.error === "timeout").length,
      deliveredUnder10s: arm.filter(r => r.advice && r.ms < 10000).length,
      longAttempts: long.length, longPassed: long.filter(r => !r.missed.length).length,
      passed: misses.filter(r => !r.missed.length).length, failures: misses.filter(r => r.missed.length),
      locationCases: locationCases.length,
      locationMisses: locationCases.filter(r => r.advice?.siteState !== reference(r).siteState).map(r => r.id),
      category: misses.filter(r => !r.missed.includes("category") && !r.missed.includes("missing review")).length,
      goal: arm.filter(r => r.advice && (r.advice.goal ?? null) === reference(r).goal).length,
      unexpected: misses.filter(r => r.missed.length).map(r => r.id),
      p50: times[Math.ceil(times.length * .5) - 1], p95: times[Math.ceil(times.length * .95) - 1],
      knownUsd: calls.reduce((sum, c) => sum + (c.usd ?? 0), 0),
      missingUsage: calls.filter(c => c.usd == null).length }));
  }
} else if (!process.argv[3]) {
  for (const r of delivered) {
    const s = scenarios.find(s => s.id === r.id)!;
    console.log(JSON.stringify({ key: key(r), id: r.id, task: prepare(s).task, focus: s.focus,
      heading: r.advice!.focus, approach: r.advice!.approach, limitation: r.advice!.limitation, match: r.advice!.match, split: r.advice!.split,
      siteState: r.advice!.siteState, baseline: r.advice!.baseline, metrics: r.advice!.metrics, priorityQuote: r.advice!.priorityQuote, workflow: r.advice!.workflow, facts: r.advice!.facts, target: r.advice!.target, related: r.advice!.related, question: r.advice!.question, accurate: null, useful: null }));
  }
} else {
  const grades = new Map<string, Grade>();
  for (const g of read(process.argv[3]) as Grade[]) {
    if (grades.has(g.key) || typeof g.accurate !== "boolean" || typeof g.useful !== "boolean" || (g.useful && !g.accurate))
      throw new Error("Invalid grade");
    grades.set(g.key, g);
  }
  if (grades.size !== delivered.length || delivered.some(r => !grades.has(key(r)))) throw new Error("Mismatched grades");
  for (const model of candidates) {
    const arm = rows.filter(r => r.model === model);
    const times = arm.map(r => r.ms).sort((a, b) => a - b);
    const calls = arm.flatMap(r => r.calls);
    const knownUsd = calls.reduce((sum, c) => sum + (c.usd ?? 0), 0);
    const useful = arm.filter(r => grades.get(key(r))?.useful).length;
    console.log(JSON.stringify({ suite, model, effort, attempts: arm.length, delivered: arm.filter(r => r.advice).length,
      accurate: arm.filter(r => grades.get(key(r))?.accurate).length, useful,
      p50: times[Math.ceil(times.length * .5) - 1], p95: times[Math.ceil(times.length * .95) - 1],
      knownUsd, missingUsage: calls.filter(c => c.usd == null).length,
      usdPerUseful: useful ? knownUsd / useful : null }));
  }
}
