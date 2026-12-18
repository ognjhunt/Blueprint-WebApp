import { axes, businessScore, type BusinessReview } from "./job-business-value";
import { createHash } from "node:crypto";
import type { JobAdvice } from "../../client/src/lib/jobAdvice";
import { criteria, type Dimension } from "./job-advice-rubric";
import { calculatorMisses, tier, type Calculator } from "./job-advice-quality";
import type { Scenario } from "./job-advice-cases";

export const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export type Attempt = { runId?: string; candidate?: string; id: string; scenario?: string; suite: string; model: string; group: string; ms: number;
  calls: { usd: number | null; status?: number }[]; advice?: JobAdvice; error?: string };
export type Replay = { path?: string; id: string; suite: string; mode: string; missed: string[]; calculator?: Calculator;
  visible?: { answer: string; diagram: object | null }; attempt: string };
export type Verdict = { business?: BusinessReview; id: string; replay: string; grades: Record<Dimension, "pass" | "fail" | "absent"> | null; usd?: number | null };

export function scorecard(cases: Scenario[], run: Attempt[], pages: Replay[], grades: Verdict[]) {
  const { model, group, suite, runId, candidate } = run[0] ?? {};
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
    if (a.runId !== runId || a.candidate !== candidate || page.path !== pages[0].path || ((runId || a.scenario) && a.scenario !== digest(s)) || a.model !== model || a.group !== group || a.suite !== suite || page.suite !== suite ||
        !Number.isFinite(a.ms) || a.ms < 0 || !!a.advice === !!a.error || !a.calls.length ||
        page.attempt !== digest(a) || judge.replay !== digest(page)) throw Error("Mismatched run for " + s.id);
    const complete = !!a.advice && page.mode === (s.clarification ? "clarification" : "reviewed");
    const failed: string[] = [];
    const checks = criteria(!!page.visible?.diagram, s.outreach);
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
    if (s.outreach && complete) {
      const reading = a.advice?.baseline;
      if (s.outreach.current) {
        const [value, period] = s.outreach.current;
        if (reading?.value !== value || reading?.period !== period) issues.add("current workload");
        if (!page.visible?.answer.replaceAll(",", "").includes(String(value))) issues.add("displayed workload");
      }
      if (s.outreach.ask && !a.advice?.question) issues.add("missing useful follow-up");
      if (s.outreach.ask === false && a.advice?.question) issues.add("unnecessary question");
    }
    const finance = [...issues].filter(m => /^(calculator|record |local wage|staff retention|hourly ceiling|setup ceiling|saved (service|setup|retention))/.test(m));
    // A wrong total, lost constraint or failed check is a whole failed job for
    // that dimension. Easy inputs and prose quality cannot offset these failures.
    const intelligence = !complete || [...issues].some(m => /^(physical capacity|category|priority|missing |supplier evidence|demo relevance|clarification|unnecessary question)/.test(m))
      ? 0 : 10 * (1 - failed.length / checks.length);
    const accuracy = s.ledger ? (complete && !finance.length ? 10 : 0) : null;
    const record = complete && ![...issues].some(m => !m.startsWith("calculator ") && m !== "displayed workload" && m !== "missing useful follow-up" && m !== "unnecessary question") ? 10 : 0;
    // A model may paraphrase and cite different source spans. Compare facts,
    // including missing values, not the exact words of the explanation.
    const advice = a.advice;
    const amount = (v: JobAdvice["target"]) => v && [v.value, v.period, v.unit?.toLowerCase()];
    const recordHash = digest([complete, advice?.kind, advice?.goal, advice?.siteState,
      amount(advice?.baseline), amount(advice?.target), advice?.basis, advice?.facts?.secondary.slice().sort(),
      advice?.metrics?.map(m => [m.goal, m.current, m.target, m.bound, m.unit]).sort(),
      advice?.capacity && [advice.capacity.mode, advice.capacity.parallel, advice.capacity.batch, advice.capacity.seconds],
      page.calculator?.pace, page.calculator?.payroll, page.calculator?.examples]);
    // An intentional clarification is tracked separately, never as a perfect consultation.
    const business = s.clarification && complete ? null : businessScore(judge.business, [...issues], complete);
    const score = business?.score ?? null;
    return { id: s.id, recordHash, tier: tier(s), kind: s.kind, payrollCheck: s.ledger?.payroll !== undefined, business, score, intelligence, accuracy, record,
      missed: [...issues], failed, ms: a.ms };
  });
  const costs = [...run.flatMap(r => r.calls.map(c => c.usd)), ...grades.filter(g => g.grades).map(g => g.usd)];
  return { suite, model, group, runId, candidate, path: pages[0].path ?? "browser", dataset: digest(cases), rows, delivered: run.filter(r => r.advice).length,
    knownUsd: costs.reduce<number>((a, b) => a + (b ?? 0), 0), unknownCosts: costs.filter(c => c == null).length,
    ...summarizeResults(rows) };
}

type Results = { id: string; tier: string; kind: string; payrollCheck: boolean; business: ReturnType<typeof businessScore> | null; score: number | null; intelligence: number; accuracy: number | null;
  record: number; missed: string[]; failed: string[]; ms: number }[];
function summarizeResults(rows: Results) {
  const mean = (values: number[]) => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
  function summarize(subset: Results) {
    const money = subset.flatMap(r => r.accuracy === null ? [] : [r.accuracy]);
    const intelligence = mean(subset.map(r => r.intelligence)), financial = mean(money), record = mean(subset.map(r => r.record));
    const diagnosticAverage = mean([intelligence, financial, record].filter((n): n is number => n !== null));
    const scores = subset.flatMap(r => r.score === null ? [] : [r.score]);
    const average = mean(scores);
    return { jobs: subset.length, assessments: scores.length, average, belowTarget: scores.filter(v => v < 9).length,
      payrollChecks: subset.filter(r => r.payrollCheck).length, pricedOrAmbiguous: money.length, intelligence, financial, record, diagnosticAverage,
      meansPass: [average, intelligence, financial, record].every(n => n !== null && n >= 9) };
  }
  const total = summarize(rows);
  const tiers = ["simple", "complex", "detailed", "long"].map(name => ({ name, ...summarize(rows.filter(r => r.tier === name)) }));
  const categories = [...new Set(rows.map(r => r.kind))].sort().map(kind => {
    return { kind, ...summarize(rows.filter(r => r.kind === kind)) };
  });
  const weak = rows.filter(r => r.missed.length || r.failed.length || (r.score !== null && r.score < 9));
  const times = rows.map(r => r.ms).sort((a,b) => a-b);
  return { total, tiers, categories, weak,
    businessDimensions: Object.fromEntries(axes.map(axis => [axis, mean(rows.flatMap(r =>
      r.business?.points ? [r.business.points[axis]] : []))])),
    strongReturnReason: rows.filter(r => r.business?.points?.next === 2).length,
    materialRisks: rows.filter(r => r.business?.flags.includes("misleading")).length,
    belowNine: rows.filter(r => r.intelligence < 9).length,
    financialErrors: rows.filter(r => r.accuracy === 0).length,
    recordErrors: rows.filter(r => r.record === 0).length,
    minimumIntelligence: Math.min(...rows.map(r => r.intelligence)),
    passes: total.meansPass && tiers.every(t => !t.jobs || t.meansPass) && rows.every(r => !r.missed.length && r.intelligence >= 9 && (r.score === null || r.score >= 9)),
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

// A repeat must be a new generation under the same candidate, not a new
// judgment of cached text. Keep both scores and every failed attempt.
export function repeatScore(runs: ReturnType<typeof scorecard>[]) {
  const first = runs[0];
  if (runs.length < 2 || new Set(runs.map(r => r.runId)).size !== runs.length ||
      runs.some(r => !r.runId || !r.candidate || r.candidate !== first.candidate ||
        r.dataset !== first.dataset || r.suite !== first.suite || r.model !== first.model ||
        r.group !== first.group || r.path !== first.path)) throw Error("Expected independent repetitions of one candidate");
  const rows = runs.flatMap(r => r.rows);
  const changes = first.rows.flatMap((row, i) =>
    runs.some(r => r.rows[i].recordHash !== row.recordHash) ? [row.id] : []);
  const failed = [...new Set(rows.filter(r => r.missed.length || r.intelligence < 9 || (r.score !== null && r.score < 9)).map(r => r.id))];
  const summary = summarizeResults(rows);
  return { ...summary, suite: first.suite, path: first.path, candidate: first.candidate,
    dataset: first.dataset, model: first.model, group: first.group, distinctJobs: first.rows.length,
    runIds: runs.map(r => r.runId), changedRecords: changes, failedJobs: failed,
    knownUsd: runs.reduce((n,r) => n + r.knownUsd, 0), unknownCosts: runs.reduce((n,r) => n + r.unknownCosts, 0),
    passes: summary.passes && !changes.length && runs.every(r => r.passes) };
}

// One passing slice (or one lucky rerun) cannot qualify a candidate. Compare
// the operational record of paraphrases against the original in each round.
export function releaseScore(pairs: ReturnType<typeof scorecard>[][]) {
  const required = ["development", "paraphrases", "reasoning", "reserve"];
  const repeated = pairs.map(repeatScore);
  if (required.length !== pairs.length || required.some(s => !repeated.some(r => r.suite === s)) ||
      repeated.some(r => r.candidate !== repeated[0].candidate || r.path !== repeated[0].path ||
        r.model !== repeated[0].model || r.group !== repeated[0].group || r.runIds.length !== 2) ||
      new Set(repeated.flatMap(r => r.runIds)).size !== 2 * pairs.length)
    throw Error("Expected distinct paired suites on the same candidate");
  const originals = pairs.find(group => group[0].suite === "development")!;
  const variants = pairs.find(group => group[0].suite === "paraphrases")!;
  const paraphraseChanges = new Set<string>();
  for (const [index, run] of variants.entries()) {
    const records = new Map(originals[index].rows.map(row => [row.id, row.recordHash]));
    for (const row of run.rows) {
      const id = row.id.replace(/-alternate$/, "-original");
      if (!records.has(id)) throw Error("Missing original " + id);
      if (records.get(id) !== row.recordHash) paraphraseChanges.add(id);
    }
  }
  return { passes: repeated.every(r => r.passes) && !paraphraseChanges.size, paraphraseChanges: [...paraphraseChanges],
    candidate: repeated[0].candidate, suites: repeated };
}
