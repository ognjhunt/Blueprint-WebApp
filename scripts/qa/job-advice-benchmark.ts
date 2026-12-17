import { ADVICE_VERSION } from "../../client/src/lib/jobAdvice";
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

export function prepare(s: Scenario) {
  const kind = jobKindFromWords(s.words);
  if (s.answer && !assessJob(s.words, kind, { priority: s.selectedPriority ?? null, answer: "" }, s.overrides).follow?.options.includes(s.answer))
    throw new Error("Follow-up is not offered for " + s.id);
  const a = assessJob(s.words, kind, { priority: s.selectedPriority ?? null, answer: s.answer ?? "" }, s.overrides);
  if (s.answer && a.choice !== s.answer) throw new Error("Invalid answer for " + s.id);
  const { task } = adviceRequest.parse({ task: a.task, consent: ADVICE_VERSION });
  return { id: s.id, kind, goal: a.goal, task };
}
