import { createHash } from "node:crypto";
import type { JobAdvice } from "../../client/src/lib/jobAdvice";
import { dimensions, type Dimension } from "./job-advice-rubric";
import { calculatorMisses, tier, type Calculator } from "./job-advice-quality";
import type { Scenario } from "./job-advice-cases";

export const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export type Attempt = { id: string; scenario?: string; suite: string; model: string; group: string; ms: number;
  calls: { usd: number | null; status?: number }[]; advice?: JobAdvice; error?: string };
export type Replay = { id: string; suite: string; mode: string; missed: string[]; calculator?: Calculator;
  visible?: { answer: string; diagram: object | null }; attempt: string };
export type Verdict = { id: string; replay: string; grades: Record<Dimension, "pass" | "fail" | "absent"> | null; usd?: number | null };

export function scorecard(cases: Scenario[], run: Attempt[], pages: Replay[], grades: Verdict[]) {
  const { model, group, suite } = run[0] ?? {};
  if (!model || !suite || !group || !cases.length || new Set(cases.map(c => c.id)).size !== cases.length)
    throw Error("Missing run or duplicate cases");
  const index = <T extends { id: string }>(inputs: T[]) => {
    const map = new Map(inputs.map(row => [row.id, row]));
    if (inputs.length !== cases.length || map.size !== cases.length || cases.some(s => !map.has(s.id)))
      throw Error("Incomplete or duplicate evaluation");
    return map;
  };
  const calls = index(run), replays = index(pages), reviews = index(grades);
  const rows = cases.map(s => {
    const a = calls.get(s.id)!, page = replays.get(s.id)!, judge = reviews.get(s.id)!;
    if ((a.scenario && a.scenario !== digest(s)) || a.model !== model || a.group !== group || a.suite !== suite || page.suite !== suite ||
        !Number.isFinite(a.ms) || a.ms < 0 || !!a.advice === !!a.error || !a.calls.length ||
        page.attempt !== digest(a) || judge.replay !== digest(page)) throw Error("Mismatched run for " + s.id);
    const complete = !!a.advice && page.mode === (s.clarification ? "clarification" : "reviewed");
    const failed: string[] = [];
    const checks = dimensions.filter(d => d !== "visual" || page.visible?.diagram);
    if (complete && !s.clarification) {
      if (!page.visible?.answer || checks.some(d => !["pass", "fail"].includes(judge.grades?.[d] ?? "")))
        throw Error("Missing independent grades for " + s.id);
      for (const d of checks) if (judge.grades![d] === "fail") failed.push(d);
    }
    const issues = new Set(page.missed);
    if (!complete) issues.add(a.error ?? "failed journey");
    if (s.ledger) {
      if (!page.calculator) issues.add("calculator missing");
      else for (const m of calculatorMisses(s, page.calculator)) issues.add(m);
    }
    const finance = [...issues].filter(m => /^(calculator|record |local wage|staff retention|hourly ceiling|setup ceiling|saved (service|setup|retention))/.test(m));
    // A wrong total, lost constraint or failed check is a whole failed job for
    // that dimension. Easy inputs and prose quality cannot offset these failures.
    const intelligence = !complete || [...issues].some(m => /^(category|priority|missing |supplier evidence|demo relevance|clarification|unnecessary question)/.test(m))
      ? 0 : 10 * (1 - failed.length / checks.length);
    const accuracy = s.ledger ? (complete && !finance.length ? 10 : 0) : null;
    const record = complete && ![...issues].some(m => !m.startsWith("calculator ")) ? 10 : 0;
    const score = (intelligence + record + (accuracy ?? 0)) / (accuracy === null ? 2 : 3);
    return { id: s.id, tier: tier(s), kind: s.kind, score, intelligence, accuracy, record,
      missed: [...issues], failed, ms: a.ms };
  });
  const costs = [...run.flatMap(r => r.calls.map(c => c.usd)), ...grades.filter(g => g.grades).map(g => g.usd)];
  return { suite, model, group, dataset: digest(cases), rows, delivered: run.filter(r => r.advice).length,
    knownUsd: costs.reduce<number>((a, b) => a + (b ?? 0), 0), unknownCosts: costs.filter(c => c == null).length,
    ...summarizeResults(rows) };
}

type Results = { id: string; tier: string; kind: string; score: number; intelligence: number; accuracy: number | null;
  record: number; missed: string[]; failed: string[]; ms: number }[];
function summarizeResults(rows: Results) {
  const mean = (values: number[]) => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
  function summarize(subset: Results) {
    const money = subset.flatMap(r => r.accuracy === null ? [] : [r.accuracy]);
    const intelligence = mean(subset.map(r => r.intelligence)), financial = mean(money), record = mean(subset.map(r => r.record));
    const average = mean([intelligence, financial, record].filter((n): n is number => n !== null));
    return { jobs: subset.length, pricedOrAmbiguous: money.length, intelligence, financial, record, average,
      meansPass: [intelligence, financial, record].every(n => n !== null && n >= 9) };
  }
  const total = summarize(rows);
  const tiers = ["simple", "complex", "detailed", "long"].map(name => ({ name, ...summarize(rows.filter(r => r.tier === name)) }));
  const categories = [...new Set(rows.map(r => r.kind))].sort().map(kind => {
    return { kind, ...summarize(rows.filter(r => r.kind === kind)) };
  });
  const weak = rows.filter(r => r.missed.length || r.failed.length || r.score < 9);
  const times = rows.map(r => r.ms).sort((a,b) => a-b);
  return { total, tiers, categories, weak, minimumIntelligence: Math.min(...rows.map(r => r.intelligence)),
    passes: total.meansPass && tiers.every(t => t.meansPass) && rows.every(r => !r.missed.length && r.intelligence >= 7),
    p50ms: times[Math.ceil(times.length * .5)-1], p95ms: times[Math.ceil(times.length * .95)-1] };
}

// Pool individual jobs, never averages from sets with different sample sizes.
// A passing set cannot compensate for another set failing its own gate.
export function combinedScore(runs: ReturnType<typeof scorecard>[]) {
  const rows = runs.flatMap(r => r.rows);
  if (runs.length !== 3 || ["practice","holdout","transfer"].some(name => !runs.some(r => r.suite === name))
      || new Set(rows.map(r => r.id)).size !== rows.length ||
      runs.some(r => r.model !== runs[0].model || r.group !== runs[0].group))
    throw Error("Expected three distinct complete suites for the same model and effort");
  const summary = summarizeResults(rows);
  return { ...summary, model: runs[0].model, group: runs[0].group, passes: summary.passes && runs.every(r => r.passes),
    knownUsd: runs.reduce((sum,r) => sum + r.knownUsd, 0), unknownCosts: runs.reduce((sum,r) => sum + r.unknownCosts, 0),
    suites: runs.map(({ suite, dataset, passes }) => ({ suite, dataset, passes })) };
}
