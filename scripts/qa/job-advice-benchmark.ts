import { ADVICE_VERSION, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { assessJob } from "../../client/src/lib/jobAssessment";
import { jobKindFromWords } from "../../client/src/lib/jobDetailKinds";
import { adviceRequest } from "../../server/utils/jobAdvice";
import type { Scenario } from "./job-advice-cases";

// Standard, short-context USD per million tokens, December 17, 2026.
// https://developers.openai.com/api/docs/pricing
// https://developers.openai.com/api/docs/guides/decisions (no charge for output)
const rates = {
  "gpt-6-luna": [0.10, 0.01, 0.125, 0.25, 0.50],
  "gpt-6.1-terra": [1, 0.05, 1.25, 2.50, 5],
  "gpt-6.2-sol": [2, 0.10, 2.50, 5, 10],
  "gpt-6.3-astra": [8, 0.40, 10, 20, 40],
} as const;
export type Candidate = keyof typeof rates;
const core: Candidate[] = ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"];
export function comparison(group: string) {
  switch (group) {
    case "low": case "medium": return { candidates: core, effort: group };
    case "sol-low": case "sol-medium": case "sol-high":
      return { candidates: ["gpt-6.2-sol"] as Candidate[], effort: group.slice(4) };
    case "astra-low": return { candidates: ["gpt-6.3-astra"] as Candidate[], effort: "low" };
    default: throw new Error("Choose low, medium, sol-low, sol-medium, sol-high or astra-low.");
  }
}
type Usage = { input_tokens: number; output_tokens: number; input_tokens_details?: {
  cached_tokens?: number; cache_write_tokens?: number; cache_write_tokens_details?: { ttl_12h_tokens?: number };
} };

export function costUsd(model: Candidate, path: "decisions" | "responses", usage?: Usage) {
  if (!usage) return null;
  const details = usage.input_tokens_details;
  const read = details?.cached_tokens ?? 0;
  const writes = details?.cache_write_tokens ?? 0;
  const long = details?.cache_write_tokens_details?.ttl_12h_tokens ?? 0;
  const fresh = usage.input_tokens - read - writes;
  const [input, cached, shortWrite, longWrite, output] = rates[model];
  if (![fresh, read, writes - long, long, usage.output_tokens].every(v => Number.isSafeInteger(v) && v >= 0)) return null;
  return (fresh * input + read * cached + (writes - long) * shortWrite + long * longWrite +
    (path === "responses" ? usage.output_tokens * output : 0)) / 1e6;
}

// Measured on the first 500-job development pass, including Luna grading.
// Planning only. Scorecards always use token usage for each actual call.
export const estimatedJourneyUsd = (attempts: number) => attempts * (6.276133825 / 500);

export function prepare(s: Scenario) {
  const kind = jobKindFromWords(s.words);
  if (s.answer && !assessJob(s.words, kind, { priority: s.selectedPriority ?? null, answer: "" }, s.overrides).follow?.options.includes(s.answer))
    throw new Error("Follow-up is not offered for " + s.id);
  const a = assessJob(s.words, kind, { priority: s.selectedPriority ?? null, answer: s.answer ?? "" }, s.overrides);
  if (s.answer && a.choice !== s.answer) throw new Error("Invalid answer for " + s.id);
  const { task } = adviceRequest.parse({ task: a.reviewTask, consent: ADVICE_VERSION });
  if (s.expected?.pay !== undefined && (a.check.pay !== s.expected.pay || a.task.includes(String(s.expected.pay))))
    throw new Error("Incorrect or exposed local wage for " + s.id);
  return { id: s.id, kind, goal: a.goal, task, matchingTask: a.task };
}

// Independent expectations. A successful HTTP response can still leave the
// customer with a wrong assessment. Compare the facts the app actually uses.
export function reviewMisses(s: Scenario, advice?: JobAdvice): string[] {
  if (!advice?.facts) return ["missing review"];
  const missed: string[] = [];
  if (!advice.kind || (advice.kind !== s.kind && !s.alternateKinds?.includes(advice.kind))) missed.push("category");
  if ((advice.goal ?? null) !== s.goal) missed.push("priority");
  if (s.siteState !== undefined && advice.siteState !== s.siteState) missed.push("state");
  if (s.clarification) {
    if (!advice.uncertain || !advice.question || advice.focus || advice.approach || advice.workflow?.length) missed.push("clarification");
  } else {
    if (!advice.focus) missed.push("missing job heading");
    if (!advice.approach) missed.push("missing approach");
    if (!advice.limitation) missed.push("missing limitation");
    if (!advice.match) missed.push("missing match reason");
    if (s.expected?.split && (!advice.split || advice.workflow?.length !== 3)) missed.push("missing decision");
    if (s.expected?.complete && advice.question) missed.push("unnecessary question");
  }
  const e = s.expected;
  if (e?.related !== undefined && advice.related !== e.related) missed.push("supplier evidence");
  if (e?.demo !== undefined && (advice.demoId ?? null) !== e.demo) missed.push("demo relevance");
  if (!e && !s.ledger) return missed;
  const a = assessJob(s.words, advice.kind ?? null, { priority: s.selectedPriority ?? null, answer: s.answer ?? "" },
    s.overrides, undefined, undefined, advice);
  // Record these checks during replay. Comparing two archives later must
  // never run yesterday's assessment through today's interpretation code.
  if (s.ledger) {
    if (a.check.pay !== s.ledger.wage) missed.push("record wage");
    if (a.check.figures.people !== s.ledger.people) missed.push("record crew");
    if (a.check.figures.weekHours !== s.ledger.hours) missed.push("record hours");
  }
  if (!e) return missed;
  if (e.ceiling !== undefined && (a.limit?.maximum ?? null) !== e.ceiling) missed.push("physical capacity");
  if (e.pay !== undefined && a.check.pay !== e.pay) missed.push("local wage");
  if (e.ranked && (!advice.priorityQuote || !a.requirements?.constraints.includes(advice.priorityQuote))) missed.push("priority evidence");
  if (e.secondary && !a.requirements?.secondary.includes(e.secondary)) missed.push("secondary priority");
  const hasPercent = ([current, target]: [number, number]) => advice.metrics?.some(m =>
    m.current === current && m.target === target && m.unit === "percent" && m.bound === "<");
  if (e.errors && !hasPercent(e.errors)) missed.push("error rate");
  if (e.loss && !hasPercent(e.loss)) missed.push("loss rate");
  if (e.metrics && (e.metrics.length !== advice.metrics?.length || e.metrics.some(expected => !advice.metrics?.some(m =>
    m.current === expected.current && m.target === expected.target && m.unit === expected.unit && m.bound === expected.bound))))
    missed.push("performance measures");
  if ((e.noPace || e.perPeriod) && a.targetPace !== undefined) missed.push("invented hourly pace");
  if (e.perPeriod && (advice.baseline?.value !== e.perPeriod[0] || a.check.target !== e.perPeriod[1] ||
      advice.baseline?.period !== a.check.targetPeriod)) missed.push("period totals");
  if (e.perHour !== undefined && a.check.figures.perHour !== e.perHour) missed.push("current pace");
  if (e.targetPace !== undefined && a.targetPace !== e.targetPace) missed.push("target pace");
  if (e.retained !== undefined && a.limitedSavings !== e.retained) missed.push("staff retention");
  if (e.maximum !== undefined && (a.check.maximum?.unit !== "usd_robot_hour" || a.check.maximum.value !== e.maximum))
    missed.push("hourly ceiling");
  if (e.setupMaximum !== undefined && a.check.setupMaximum !== e.setupMaximum) missed.push("setup ceiling");
  return missed;
}
