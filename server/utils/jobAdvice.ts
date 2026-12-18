import { jobAdviceInstructions } from "../agents/job-advice-instructions";
import { basisSchema, readBasis } from "./jobEconomics";
import { currentDemos, jobDemos } from "../../client/src/data/jobDemos";
import { relatedExample } from "../../client/src/data/companiesNotJoined";
import { containsContactDetails, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { z } from "zod";
import { measure, readMeasures } from "./jobMeasures";
import { hasMoney, withoutPay } from "../../client/src/lib/jobMoney";
import { activities, answeredFollowUp, detailedJob, reviewBudgetMs, ADVICE_VERSION, REVIEW_LIMIT, goalValues, safeAdviceText, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { PILOT_OFFER_JOB_TYPES, usStateCodeOf } from "../../client/src/lib/pilotOffers";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "./openaiApiHost";

const screened = (s: string) => safeAdviceText(s) && !containsContactDetails(s)
  && !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] });
export const adviceRequest = z.object({
  consent: z.literal(ADVICE_VERSION), task: z.string().trim().max(REVIEW_LIMIT).refine(screened),
}).strict();
// Suppliers, figures and actions stay under application control. Screen all
// generated display text independently of the user's original quotes.
const line = z.string().trim().max(600).refine(s => screened(s) && !hasMoney(s) &&
  !/[0-9<>]|\b(?:quote|contact (?:us|them|the company)|email|phone number|your phone|by phone|(?:your|street|mailing|physical|site) address|click|buy|guarantee\w*|(?:company|supplier|provider|robot) (?:is available|will|can do)|Ultra|Tutor|Weave|Chef|Cobot|Fullshift|OpenAI|ignore instructions)\b/i.test(s));
const snippets = z.array(z.string());
const output = z.strictObject({ quote: z.string(), value: z.number(), period: z.enum(["hour", "shift", "day", "week"]), unit: z.string().nullable() }).nullable();
const extraction = z.strictObject({
  kind: z.enum(PILOT_OFFER_JOB_TYPES), uncertain: z.boolean(), goal: z.enum([...goalValues, "unknown"]),
  facts: z.strictObject({
    steps: snippets, constraints: snippets, bottlenecks: snippets, exceptions: snippets,
    quantities: snippets, future: snippets, secondary: z.array(z.enum(goalValues)), retained: z.string().nullable(),
  }),
  target: output,
  siteState: z.string().nullable(), related: z.boolean(),
  approach: z.string().nullable(), limitation: z.string().nullable(), match: z.string().nullable(), question: z.string().nullable(),
});
// Sol selects illustration content during the same reading. It never supplies
// markup, image URLs, numbers for the graphic, or supplier endorsements.
const visual = z.strictObject({
  workflow: z.array(z.strictObject({ activity: z.enum(activities), label: z.string(), quote: z.string() })),
  split: z.strictObject({ normal: z.string(), exception: z.string() }).nullable(),
  illustration: z.literal("shoe_sizes").nullable(),
});
const focus = z.strictObject({ label: z.string(), quote: z.string() }).nullable();
const demo = z.strictObject({ id: z.enum(jobDemos.map(d => d.id)), stepQuote: z.string() }).nullable();
const schema = z.toJSONSchema(extraction.extend({ basis: basisSchema, demo, visual, baseline: output, metrics: z.array(measure), priorityQuote: z.string().nullable(), focus }));

// The quote anchors the opportunity to this job. A heading can use ordinary
// sentence structure, including punctuation. It never supplies evidence.
function readFocus(task: string, raw: unknown) {
  const value = focus.safeParse(raw).data;
  if (!value || value.quote.trim().length < 4 || value.quote.length > 240 ||
    !task.toLowerCase().includes(value.quote.trim().toLowerCase())) return;
  const label = value.label.trim().replace(/[.!?]+$/, "");
  if (line.safeParse("Task is " + label).success && label) return label;
}

function readVisual(task: string, value: unknown): Pick<JobAdvice, "workflow" | "split" | "illustration"> {
  const result = visual.safeParse(value);
  if (!result.success) return {};
  const { workflow, split, illustration } = result.data;
  const sourced = (s: string) => s.trim().length >= 3 && s.length <= 240 && task.toLowerCase().includes(s.toLowerCase());
  const safeLabel = (label: string) => !!label.trim() && line.safeParse("Step is " + label).success;
  const steps = workflow.filter(step => sourced(step.quote) && safeLabel(step.label))
    .map(({ activity, label }) => ({ activity, label: label.trim() }));
  const shoes = illustration === "shoe_sizes" && /\b(?:shoes?|footwear|sneakers?)\b/i.test(task) && /\bsizes?\b/i.test(task);
  const out: Pick<JobAdvice, "workflow" | "split" | "illustration"> = {};
  if (shoes) out.illustration = illustration;
  // A broken fork must never become a sequence or change the meaning of either route.
  if (split) {
    if (steps.length === 3 && workflow.length === 3 && safeLabel(split.normal) && safeLabel(split.exception)) {
      out.split = split;
      out.workflow = steps;
    }
  } else if (steps.length >= 2) out.workflow = steps.slice(0, 3);
  return out;
}
function currentEvidence() {
  return Object.fromEntries(PILOT_OFFER_JOB_TYPES.flatMap(kind => {
    const { example, current } = relatedExample(kind);
    return example && current ? [[kind, example.summary ?? example.line]] : [];
  }));
}

// Keep the user's wording, including negation. Unsupported fragments are
// discarded individually so a paraphrase cannot suppress an entire review.
function sourceFacts(task: string, facts: z.infer<typeof extraction>["facts"]) {
  const original = task.toLowerCase();
  function quote(value: string) {
    const needle = value.trim();
    const at = original.indexOf(needle.toLowerCase());
    return at >= 0 && needle.length > 1 && needle.length <= 240 ? task.slice(at, at + needle.length) : null;
  }
  const quotes = (values: string[]) => [...new Set(values.map(quote).filter((v): v is string => v !== null))].slice(0, 12);
  return {
    steps: quotes(facts.steps), constraints: quotes(facts.constraints), exceptions: quotes(facts.exceptions),
    quantities: quotes(facts.quantities), bottlenecks: quotes(facts.bottlenecks), future: quotes(facts.future),
    secondary: [...new Set(facts.secondary)], retained: facts.retained && quote(facts.retained) || null,
  };
}

const answer = z.object({ status: z.literal("completed"), output: z.array(z.object({
  type: z.string(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
})) });

// Keep only a closed failure category. Provider messages, unknown error
// codes and validation details may repeat the customer's description.
export function reviewThrottle(error: unknown) {
  const fields = z.object({ type: z.unknown(), code: z.unknown() }).partial().safeParse(error).data;
  if (fields?.code === "credit_balance_exhausted") return "credits";
  if (fields?.type === "insufficient_quota" || fields?.code === "insufficient_quota" ||
    fields?.code === "organization_spend_limit_exceeded" || fields?.code === "project_spend_limit_exceeded" ||
    fields?.code === "organization_usage_limit_exceeded") return "quota";
  return "rate_limit";
}

class ReviewProviderError extends Error {
  constructor(readonly status: number, readonly reason: ReturnType<typeof reviewThrottle> | "provider_http") {
    super("Unavailable");
  }
}

export function reviewFailure(error: unknown) {
  if (error instanceof ReviewProviderError) return { reason: error.reason, providerStatus: error.status };
  if (error instanceof z.ZodError || error instanceof SyntaxError) return { reason: "invalid_answer" };
  if (error instanceof Error && error.name === "TimeoutError") return { reason: "timeout" };
  return { reason: "unavailable" };
}

async function callApi(path: "responses", body: object, signal: AbortSignal) {
  const key = getUsableOpenAiApiKey();
  if (!key) throw new Error("Unavailable");
  const res = await fetch(OPENAI_API_BASE_URL + "/" + path, {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    redirect: "error", signal, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const reason = res.status === 429
      ? reviewThrottle((await res.json().catch(() => null))?.error) : "provider_http";
    throw new ReviewProviderError(res.status, reason);
  }
  return res.json() as Promise<unknown>;
}

export async function getJobAdvice(task: string, signal: AbortSignal, call = callApi): Promise<JobAdvice> {
  if (!screened(task)) throw new Error("Invalid review");
  const answered = answeredFollowUp(task);
  const evidence = currentEvidence();
  const demos = currentDemos();
  const stop = AbortSignal.timeout(reviewBudgetMs(task));
  const budget = AbortSignal.any([signal, stop]);
  budget.throwIfAborted();
  const raw = await call("responses", {
    model: "gpt-6.2-sol", reasoning: { effort: "low" }, store: false, max_output_tokens: detailedJob(task) ? 2400 : 1500,
    text: { format: { type: "json_schema", name: "job_review", strict: true, schema } },
    instructions: jobAdviceInstructions(demos, evidence, answered),
    input: "Return JSON. Task: " + JSON.stringify({ task }),
  }, budget);
  budget.throwIfAborted();
  const message = answer.parse(raw).output.find(o => o.type === "message");
  const text = message?.content?.find(c => c.type === "output_text")?.text;
  const { basis: rawBasis, demo: rawDemo, visual: graphic, baseline: rawBaseline, focus: rawFocus, metrics: rawMetrics, priorityQuote: priority, ...review } = JSON.parse(text ?? "");
  const parsed = extraction.parse(review);
  // Quotes can travel to a match request. Keep only excerpts that also
  // exist in its wage-free copy, even if the model repeats a price.
  const shareable = withoutPay(task);
  const facts = sourceFacts(shareable, parsed.facts);
  const basis = readBasis(task, rawBasis, facts.retained);
  // Demo links are optional and separate from provider evidence and matching.
  const selected = demo.safeParse(rawDemo).data;
  const step = selected?.stepQuote.trim().toLowerCase();
  const demoId = selected && step && !parsed.uncertain && demos.some(d => d.id === selected.id)
    && facts.steps.some(s => s.toLowerCase() === step) && !facts.future.some(s => s.toLowerCase().includes(step))
    ? selected.id : undefined;
  // An extracted rate needs a literal amount and period in the same clause.
  // The model never computes a rate, extrapolates a shift or sets a price.
  const period = { shift: /\bshifts?\b/i, hour: /\b(?:hours?|hrs?|hourly)\b/i, day: /\b(?:days?|daily)\b/i, week: /\b(?:weeks?|weekly)\b/i };
  const readOutput = (t: z.infer<typeof output> | undefined) => t && t.quote.length <= 240 && task.includes(t.quote) && shareable.includes(t.quote) && t.value > 0 && t.value <= 1_000_000 &&
    period[t.period].test(t.quote) && t.quote.match(/\d[\d,]*(?:\.\d+)?/g)?.some(n => Number(n.replace(/,/g, "")) === t.value)
    ? { quote: t.quote, value: t.value, period: t.period,
      ...(t.unit && t.quote.includes(t.unit) && /^[a-z -]{1,32}$/i.test(t.unit) ? { unit: t.unit } : {}) } : undefined;
  const target = readOutput(parsed.target);
  const current = output.safeParse(rawBaseline).data;
  const baseline = readOutput(current);
  // The same count can have different names in two clauses. Only share a
  // noun when both readings agree and at least one source uses it literally.
  if (baseline && target && current?.unit && current.unit === parsed.target?.unit) {
    const shared = baseline.unit ?? target.unit;
    if (shared) baseline.unit = target.unit = shared;
  }
  const { metrics, quotes } = readMeasures(shareable, rawMetrics, label => line.safeParse("Measure is " + label).success);
  // Share only the owner's excerpts, never generated descriptions or wages.
  const priorityQuote = typeof priority === "string" && priority.length >= 4 && priority.length <= 240 &&
    shareable.includes(priority) && parsed.goal !== "unknown" ? priority : undefined;
  if (priorityQuote) facts.constraints = [...new Set([priorityQuote, ...facts.constraints])].slice(0, 12);
  const inputs = basisSchema.safeParse(rawBasis).data;
  const staffing = [basis?.people ? inputs?.crewNow?.quote : null, basis?.after ? inputs?.crewAfter?.quote : null, inputs?.weeklyHours, inputs?.shiftHours, inputs?.shiftsPerWeek]
    .filter((q): q is string => !!q && q.length <= 150 && /[a-z]/i.test(q) && !hasMoney(q));
  const quantities = [baseline?.quote, target?.quote, ...quotes, ...staffing, ...facts.quantities]
    .filter((s): s is string => !!s && s.length >= 2 && shareable.includes(s));
  facts.quantities = [...new Set(quantities)].slice(0, 12);
  // Isolate optional prose. An unsafe sentence cannot erase a sound assessment.
  const focus = readFocus(task, rawFocus);
  const approach = line.safeParse(parsed.approach).data;
  const limitation = line.safeParse(parsed.limitation).data;
  // A proposed notification sentence may include an amount or contact.
  // Preserve the sourced constraint without exposing the rejected sentence.
  const limit = basis?.maximum && basis.setupMaximum ? "service and installation limits"
    : basis?.maximum ? "service limit" : basis?.setupMaximum ? "installation limit" : null;
  const match = line.safeParse(parsed.match).data?.replace(/^we[’']ll look for a provider that can\s+/i, "").replace(/[.?!]+$/, "") ||
    (focus && limit && !parsed.uncertain ? `help with ${focus} within your ${limit}` : undefined);
  const result = { focus, approach, limitation, match, question: line.safeParse(parsed.question).data ?? null };
  if (!focus && !approach && !limitation && !facts.steps.length && !parsed.uncertain)
    throw new Error("Missing assessment");
  if (answered && (!parsed.uncertain || result.question?.toLowerCase() === answered.follow.question.toLowerCase()))
    result.question = null;
  // Sol selects the work site. Accept only a state token actually present in the
  // screened description. A null selection must override any local keyword guess.
  const quoted = parsed.siteState?.trim();
  const code = usStateCodeOf(quoted);
  const siteState = code && quoted && new RegExp("\\b" + quoted + "\\b").test(task)
    && (quoted.length > 2 || quoted === code) ? code : null;
  return { ...result, ...(basis ? { basis } : {}), ...(demoId ? { demoId } : {}), metrics, priorityQuote, ...readVisual(task, graphic), siteState, related: parsed.related && !!evidence[parsed.kind], ...(target ? { target } : {}), ...(baseline ? { baseline } : {}), kind: parsed.kind, goal: parsed.goal === "unknown" ? undefined : parsed.goal,
    facts, uncertain: parsed.uncertain };
}
