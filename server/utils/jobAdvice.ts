import { shortJob } from "./shortJob";
import { jobEvidenceContext } from "../agents/taskSota";
import { POSTING_OPEN } from "../../client/src/lib/client-env";
import { workLabels } from "../../client/src/lib/managedContract";
import { jobAdviceInstructions } from "../agents/job-advice-instructions";
import { createHash } from "node:crypto";
import { capacitySchema, readCapacity } from "./jobCapacity";
import { deploymentReading, readPreferences } from "./deploymentPreferences";
import { amount, basisSchema, readBasis } from "./jobEconomics";
import { currentDemos, jobDemos } from "../../client/src/data/jobDemos";
import { currentSetups, deployableSetups } from "../../client/src/data/deployableSetups";
import { relatedExample } from "../../client/src/data/companiesNotJoined";
import { containsContactDetails, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { z } from "zod";
import { measure, readMeasures } from "./jobMeasures";
import { hasMoney, withoutPay } from "../../client/src/lib/jobMoney";
import { cleanCity, validCity } from "../../client/src/lib/taskUpdates";
import { activities, jobVerdicts, answeredFollowUp, detailedJob, reviewBudgetMs, ADVICE_VERSION, ADVICE_VERSION_2026_12_21, ADVICE_VERSION_2026_12_20, ADVICE_VERSION_BEFORE_VIDEO, REVIEW_LIMIT, goalValues, safeAdviceText, noContactShapes, enoughToCheck, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { PILOT_OFFER_JOB_TYPES, usStateCodeOf } from "../../client/src/lib/pilotOffers";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "./openaiApiHost";

const noContact = (s: string) => noContactShapes(s) && !containsContactDetails(s)
  && !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] });
/** A sentence the review wrote. */
export const screened = (s: string) => safeAdviceText(s) && noContact(s);
/** The job as a person sent it: one word is enough to check. */
const takenTask = (s: string) => enoughToCheck(s) && noContact(s);
export const adviceRequest = z.object({
  consent: z.enum([ADVICE_VERSION, ADVICE_VERSION_2026_12_21, ADVICE_VERSION_2026_12_20, ADVICE_VERSION_BEFORE_VIDEO]), task: z.string().trim().max(REVIEW_LIMIT).refine(takenTask),
  emailLink: z.string().regex(/^[a-f0-9]{48}$/).optional().catch(undefined),
  // A video added on the home page (owner, 2026-12-20), by the id its upload returned. Anything else is dropped: the check
  // then runs on the words alone.
  video: z.string().uuid().optional().catch(undefined),
  // The notice from before videos says nothing of one, so a press under it never carries one.
}).strict().refine(body => body.consent !== ADVICE_VERSION_BEFORE_VIDEO || !body.video);
// Suppliers, figures and actions stay under application control. Screen all
// generated display text independently of the user's original quotes.
const line = z.string().trim().max(600).refine(s => screened(s) && !hasMoney(s) &&
  !/\b(?:Ultra|Tutor|Weave|Chef|Cobot)\b/.test(s) &&
  !/[0-9<>]|\b(?:quote|contact (?:us|them|the company)|email|phone number|your phone|by phone|(?:your|street|mailing|physical|site) address|click|buy|guarantee\w*|(?:company|supplier|provider) (?:is available|will|can do)|(?:ultra|tutor|weave|chef|cobot) (?:robotics|intelligence|offers|reports|can|will)|Fullshift|OpenAI|ignore instructions)\b/i.test(s));
const snippets = z.array(z.string());
const output = z.strictObject({ quote: z.string(), value: z.number(), period: z.enum(["hour", "shift", "day", "week"]), unit: z.string().nullable() }).nullable();
const job = z.strictObject({
  kind: z.enum(PILOT_OFFER_JOB_TYPES), uncertain: z.boolean(), goal: z.enum([...goalValues, "unknown"]),
  facts: z.strictObject({
    steps: snippets, constraints: snippets, bottlenecks: snippets, exceptions: snippets,
    quantities: snippets, future: snippets, secondary: z.array(z.enum(goalValues)), retained: z.string().nullable(),
  }),
  siteState: z.string().nullable(),
});
const assessment = z.strictObject({
  related: z.boolean(),
  approach: z.string().nullable(), match: z.string().nullable(), question: z.string().nullable(),
  outlook: z.string().nullable(),
});
// Sol selects illustration content during the same reading. It never supplies
// markup, image URLs, numbers for the graphic, or supplier endorsements.
const visual = z.strictObject({
  workflow: z.array(z.strictObject({ activity: z.enum(activities), label: z.string(), quote: z.string() })),
  split: z.strictObject({ normal: z.string(), exception: z.string() }).nullable(),
  illustration: z.literal("shoe_sizes").nullable(),
});
const focus = z.strictObject({ label: z.string(), quote: z.string() }).nullable();
const demo = z.strictObject({ id: z.enum([...jobDemos, ...deployableSetups].map(d => d.id)), stepQuote: z.string() }).nullable();
// New display fields are independent of the matching requirements and optional on old records.
const decision = z.strictObject({
  verdict: z.enum(jobVerdicts), scope: focus, benefit: focus, siteCity: z.string().nullable(),
  progress: z.strictObject({ kind: z.enum(PILOT_OFFER_JOB_TYPES), stepQuote: z.string() }).nullable(),
});
// Generate the sourced record before the advice. This lets a single response
// use the same goal, staffing, limits and exceptions for each recommendation.
// A reply recorded before the outlook existed still reads. So does one from when the
// answer ran to a second pair of sentences (limitation), which the model no longer writes.
const extraction = job.extend({ target: output, ...assessment.shape, outlook: assessment.shape.outlook.optional(),
  limitation: z.string().nullable().optional() });
const invitation = z.strictObject({ draft: z.string(), edited: line }).nullable();
const label = <K extends keyof typeof workLabels>(key: K) => {
  type Value = keyof typeof workLabels[K] & string;
  return z.enum(Object.keys(workLabels[key]) as [Value, ...Value[]]);
};
const firstRobot = z.strictObject({
  scope: z.enum(["first_robot", "out_of_scope", "unclear"]),
  task: label("task").nullable(), item: label("item").nullable(), feed: label("feed").nullable(),
  variation: z.array(label("variation")), finish: z.array(label("finish")), unit: label("unit").nullable(),
});
// Only generate fields the buyer path uses. Old submissions and the separate
// posting flow still support the older visual, forecast and invitation fields.
const checkSchema = z.toJSONSchema(job.extend({
  firstRobot, priorityQuote: z.string().nullable(), deployment: deploymentReading, basis: basisSchema.required().nullable(),
  baseline: output, target: output, capacity: capacitySchema, metrics: z.array(measure), focus, demo,
  ...decision.pick({ verdict: true, scope: true, siteCity: true }).shape,
  ...assessment.pick({ related: true, approach: true, question: true }).shape,
}));
// The wire format for a straightforward job avoids repeating the same
// excerpt as a heading, scope, and demo selection, and generating a long
// set of empty preference, cost and schedule fields. The public contract
// and the validation path below are shared with the detailed reading.
const simpleReading = z.strictObject({
  kind: job.shape.kind, goal: job.shape.goal, firstRobot,
  steps: snippets,
  notes: z.array(z.strictObject({
    field: z.enum(["items", "presentation", "acceptance", "constraints", "bottlenecks", "exceptions", "retained", "future"]),
    quote: z.string(),
  })),
  siteState: job.shape.siteState, siteCity: decision.shape.siteCity, focus: z.string().nullable(),
  demoId: demo.unwrap().shape.id.nullable(), related: assessment.shape.related, verdict: decision.shape.verdict,
  approach: assessment.shape.approach, question: assessment.shape.question,
});
const simpleSchema = z.toJSONSchema(simpleReading);

function expandReading(data: unknown, simple: NonNullable<ReturnType<typeof shortJob>>) {
  const { steps, notes, focus, demoId, ...rest } = simpleReading.parse(data);
  const quotes = (key: typeof notes[number]["field"]) => notes.filter(n => n.field === key).map(n => n.quote);
  const lead = steps[0];
  const uncertain = rest.verdict === "unclear" || rest.firstRobot.scope === "unclear";
  return {
    ...rest, ...simple, uncertain,
    facts: {
      steps, constraints: quotes("constraints"), exceptions: quotes("exceptions"), future: quotes("future"),
      quantities: [], bottlenecks: quotes("bottlenecks"), retained: quotes("retained")[0] ?? null,
      secondary: simple.metrics.length && rest.goal !== "quality" ? ["quality"] : [],
    },
    deployment: {
      payment: null, authority: null, nextStep: null, monthlyBudget: null, robotHours: null,
      items: quotes("items"), acceptance: quotes("acceptance"), presentation: quotes("presentation"),
    },
    focus: focus && lead ? { label: focus, quote: lead } : null,
    demo: demoId && lead ? { id: demoId, stepQuote: lead } : null,
  };
}
const postingSchema = z.toJSONSchema(job.extend({
  firstRobot,
  priorityQuote: z.string().nullable(), deployment: deploymentReading, basis: basisSchema.required(), baseline: output, target: output,
  capacity: capacitySchema, metrics: z.array(measure), focus, demo, visual, ...decision.shape, ...assessment.shape, invitation,
}));

// Keep the earlier match wording if a fixed process is already at capacity.
// The edited clause is display copy only. Reject it as a whole instead of
// salvaging a sentence that may no longer contain the owner's constraint.
function readInvitation(task: string, text: string) {
  const fixed = /\b(fixed|can(?:not|'t|’t) (?:be (?:shortened|changed|reduced)|cool faster|change)|must (?:dry|cool|cure)|needs? (?:exactly )?\w+ (?:minutes|hours))\b/i;
  const busy = /\b(non-?stop|continuously|(?:always|already runs?|already running) full|never idle|without a break|around the clock|runs? full)\b/i;
  if (fixed.test(task) && busy.test(task)) return;
  if (!/^show (?:how|whether) [a-z]/.test(text) || !/^[\p{L} ,’'-]+\p{L}$/u.test(text) ||
    /\b(?:never miss|perfect|zero (?:errors?|leaks?|defects?)|always|already|proven|will|available|by next|next (?:week|month|year)|within (?:days|weeks|months))\b/i.test(text)) return;
  const words = text.toLowerCase().replaceAll(",", "").split(/\s+/);
  if (words.length < 5 || words.length > 24) return;
  const phrases = words.slice(3).map((_, i) => words.slice(i, i + 4).join(" "));
  if (new Set(phrases).size !== phrases.length) return;

  // "No attendant until opening" doesn't promise a release at opening.
  // Strip only a staff action's trailing time, preserving actual deadlines.
  const end = / at (opening|dawn|sunrise|noon|midnight|closing)$/i.exec(text);
  if (!end) return text;
  const time = end[1].toLowerCase();
  const lower = task.toLowerCase();
  const boundary = lower.indexOf("until " + time);
  if (boundary < 0 || new RegExp("\\b(?:at|by|before) " + time + "\\b").test(lower)) return text;
  const context = lower.slice(0, boundary).split(/[.!?]/).at(-1) ?? "";
  const remaining = text.slice(0, end.index);
  return /\b(?:no|not|nobody|unavailable|isn't|isn’t|won't|won’t)\b.{0,60}$/.test(context) &&
    /\b(?:attendant|employee|operator|staff|clerk|driver|crew|supervisor|worker)\b[^,]{0,42}\b(?:must|has to|to) [^,]{2,55}$/i.test(remaining)
    ? remaining : text;
}

// A short quote may also occur inside a larger amount. Verify each
// occurrence in the source, including the digits outside the quote.
function hasOutputValue(text: string, quote: string, value: number, from = 0) {
  if (!quote.length || quote.length > 240 || value <= 0 || value > 1_000_000) return false;
  for (const token of quote.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?|\.\d+/g)) {
    if (Number(token[0].replaceAll(",", "")) !== value) continue;
    for (let at = text.indexOf(quote, from); at >= 0; at = text.indexOf(quote, at + 1)) {
      const start = at + token.index!;
      const left = text.slice(Math.max(0, start - 2), start);
      const right = text.slice(start + token[0].length, start + token[0].length + 3);
      if (!/(?:[\d.$]|\d,)$/.test(left) && !/^(?:\d|[.,]\d|%|[km]\b)/i.test(right)) return true;
    }
  }
  return false;
}

// Accept a city only as part of a stated work location. A selected state on its
// own, a destination, a device location or an unrelated mention is insufficient.
function readSiteCity(task: string, raw: unknown, state: string) {
  if (typeof raw !== "string") return;
  const city = cleanCity(raw);
  if (!validCity(city)) return;
  const at = task.toLowerCase().indexOf((city + ", " + state).toLowerCase());
  if (at < 0 || !/^($|[\s.,!?])/u.test(task.slice(at + city.length + state.length + 2))) return;
  const before = task.slice(0, at);
  if (!/(?:^|\b(?:in|at|based in|located in|site:|location:) )$/i.test(before)
      || /\b(?:ship(?:ping|ped)?|deliver(?:y|ed)?|headquarters|customer|office|destination|future|moving to)\b[^.!?]*$/i.test(before)) return;
  return task.slice(at, at + city.length);
}

// The quote anchors the opportunity to this job. A heading can use ordinary
// sentence structure, including punctuation. It never supplies evidence.
function readFocus(task: string, raw: unknown) {
  const value = focus.safeParse(raw).data;
  if (!value || value.quote.trim().length < 4 || value.quote.length > 240 ||
    !task.toLowerCase().includes(value.quote.trim().toLowerCase())) return;
  // The heading supplies "a robot for". A label that repeats it would double it.
  const label = value.label.trim().replace(/[.!?]+$/, "").replace(/^(?:an?\s+|the\s+)?robots?\s+for\s+/i, "");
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
function sourceFacts(task: string, facts: z.infer<typeof extraction>["facts"], handling?: z.infer<typeof deploymentReading>) {
  const original = task.toLowerCase();
  function quote(value: string) {
    const needle = value.trim();
    const at = original.indexOf(needle.toLowerCase());
    return at >= 0 && needle.length > 1 && needle.length <= 240 ? task.slice(at, at + needle.length) : null;
  }
  const quotes = (values: string[]) => [...new Set(values.map(quote).filter((v): v is string => v !== null))].slice(0, 12);
  return {
    ...(handling ? { items: quotes(handling.items), presentation: quotes(handling.presentation), acceptance: quotes(handling.acceptance) } : {}),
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

// Only the HTTP route collects these counters. No task text, extracted values
// or model output are part of an event. A rejection may be correct.
export type ReviewFlag = "baseline" | "target" | "capacity" | "metric" | "state" | "basis"
  | "wage" | "service_limit" | "setup_limit" | "weekly_hours" | "approach" | "limitation" | "match";

export const reviewModel = { model: "gpt-6.2-sol", reasoning: { effort: "low" } } as const;
export type ReviewTelemetry = {
  compactReview?: boolean;
  promptHash?: string;
  evidenceMs?: number;
  modelMs?: number;
  inputTokens?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
};
// Whitelist counts only. A provider envelope can contain private text even on errors.
const tokens = z.number().int().nonnegative().safe();
const usageSchema = z.object({ usage: z.object({
  input_tokens: tokens, output_tokens: tokens,
  input_tokens_details: z.object({ cached_tokens: tokens, cache_write_tokens: tokens.nullish() }).nullish(),
  output_tokens_details: z.object({ reasoning_tokens: tokens }).nullish(),
}) });

/**
 * `video` is what a video the person added shows, as the video reader described it (`jobCheckVideo.ts`). It travels beside
 * the task, never inside it: every quote and figure below is still checked against the task alone.
 */
export async function getJobAdvice(task: string, signal: AbortSignal, call = callApi, flags?: Set<ReviewFlag>, telemetry?: ReviewTelemetry,
  video?: string, posting = POSTING_OPEN): Promise<JobAdvice> {
  if (!takenTask(task)) throw new Error("Invalid review");
  const answered = answeredFollowUp(task);
  const evidence = currentEvidence();
  // A setup we can deploy joins the same single pick, first. With none listed the prompt is unchanged.
  const demos = [...currentSetups(), ...currentDemos()];
  const stop = AbortSignal.timeout(reviewBudgetMs(task));
  const budget = AbortSignal.any([signal, stop]);
  budget.throwIfAborted();
  const simple = !posting && !video && !answered ? shortJob(task) : undefined;
  if (telemetry) telemetry.compactReview = !!simple;
  const schema = posting ? postingSchema : simple ? simpleSchema : checkSchema;
  const instructions = jobAdviceInstructions(demos, evidence, answered, Boolean(video), posting, !!simple);
  const { fixed } = instructions;
  const evidenceStart = performance.now();
  const context = await jobEvidenceContext(task, budget);
  if (telemetry) telemetry.evidenceMs = Math.round(performance.now() - evidenceStart);
  budget.throwIfAborted();
  const extra = [instructions.extra, context].filter(Boolean).join("\n");
  if (telemetry) telemetry.promptHash = createHash("sha256")
    .update(JSON.stringify([extra ? fixed + "\n" + extra : fixed, schema])).digest("hex");
  const developer = (text: string) => ({ role: "developer", content: [{ type: "input_text", text }] });
  const body = {
    ...reviewModel, store: false, max_output_tokens: detailedJob(task) ? 2400 : 1500,
    text: { format: { type: "json_schema", name: "job_review", strict: true, schema } },
    // This model never caches top-level `instructions`, so the fixed words lead the input as a developer message that ends
    // in the one cache breakpoint. Explicit mode writes nothing else: the visitor's words are never cached.
    prompt_cache_options: { mode: "explicit", ttl: "30m" },
    input: [
      { role: "developer", content: [{ type: "input_text", text: fixed, prompt_cache_breakpoint: { mode: "explicit" } }] },
      ...(extra ? [developer(extra)] : []),
      { role: "user", content: "Return JSON. Task: " + JSON.stringify(video ? { task, video } : { task }) },
    ],
  };
  const modelStart = performance.now();
  let raw: unknown;
  try {
    raw = await call("responses", body, budget);
  } catch (error) {
    // A body read can fail with AbortError even when the deadline fired.
    budget.throwIfAborted();
    throw error;
  } finally {
    if (telemetry) telemetry.modelMs = Math.round(performance.now() - modelStart);
  }
  if (telemetry) {
    const usage = usageSchema.safeParse(raw).data?.usage;
    if (usage) {
      telemetry.inputTokens = usage.input_tokens;
      telemetry.outputTokens = usage.output_tokens;
      if (usage.input_tokens_details) telemetry.cachedTokens = usage.input_tokens_details.cached_tokens;
      if (usage.input_tokens_details?.cache_write_tokens != null) telemetry.cacheWriteTokens = usage.input_tokens_details.cache_write_tokens;
      if (usage.output_tokens_details) telemetry.reasoningTokens = usage.output_tokens_details.reasoning_tokens;
    }
  }
  budget.throwIfAborted();
  const message = answer.parse(raw).output.find(o => o.type === "message");
  const text = message?.content?.find(c => c.type === "output_text")?.text;
  const decoded = JSON.parse(text ?? "");
  // Older recordings may use the full shape even for a short description.
  const reading = simple && !Object.hasOwn(decoded, "facts") ? expandReading(decoded, simple) : decoded;
  const { firstRobot: rawWork, verdict: rawVerdict, scope, benefit, invitation: rawInvitation, siteCity: rawCity, progress: rawProgress,
    deployment, capacity: rawCapacity, basis: rawBasis, demo: rawDemo, visual: graphic, baseline: rawBaseline, focus: rawFocus, metrics: rawMetrics, priorityQuote: priority, ...review } = reading;
  const parsed = extraction.parse(posting ? review : { match: null, ...review });
  const work = firstRobot.safeParse(rawWork).data;
  // Quotes can travel to a match request. Keep only excerpts that also
  // exist in its wage-free copy, even if the model repeats a price.
  const shareable = withoutPay(task);
  const handling = deploymentReading.safeParse(deployment).data;
  const facts = sourceFacts(shareable, parsed.facts, handling);
  const preferences = readPreferences(task, handling);
  const basis = readBasis(task, rawBasis, facts.retained);
  // Demo links are optional and separate from provider evidence and matching.
  const selected = demo.safeParse(rawDemo).data;
  const step = selected?.stepQuote.trim().toLowerCase();
  const demoId = selected && step && !parsed.uncertain && demos.some(d => d.id === selected.id)
    && facts.steps.some(s => s.toLowerCase() === step) && !facts.future.some(s => s.toLowerCase().includes(step))
    ? selected.id : undefined;
  // A rate needs both a literal quantity and a supported period.
  // The model never computes a rate, extrapolates a shift or sets a price.
  // Work done once each night or morning recurs daily, so those words name a day.
  const period = { shift: /\bshifts?\b/i, hour: /\b(?:hours?|hrs?|hourly)\b/i, day: /\b(?:days?|daily|nights?|nightly|mornings?|evenings?)\b/i, week: /\b(?:weeks?|weekly)\b/i };
  // The count noun is the owner's own word: inside the quote, or in the same
  // sentence when the quote holds only the number and its period.
  const sentenceOf = (quote: string) => {
    const at = shareable.indexOf(quote);
    const before = Math.max(shareable.lastIndexOf(".", at), shareable.lastIndexOf("?", at), shareable.lastIndexOf("!", at), shareable.lastIndexOf("\n", at));
    const after = shareable.slice(at + quote.length).search(/[.?!\n]/);
    return shareable.slice(before + 1, after < 0 ? undefined : at + quote.length + after);
  };
  const named = (unit: string, quote: string) => quote.includes(unit) ||
    new RegExp("\\b" + unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(sentenceOf(quote));
  const readOutput = (t: z.infer<typeof output> | undefined) => t && period[t.period].test(t.quote) &&
    shareable.includes(t.quote) && hasOutputValue(task, t.quote, t.value)
    ? { quote: t.quote, value: t.value, period: t.period,
      ...(t.unit && /^[a-z -]{1,32}$/i.test(t.unit) && named(t.unit, t.quote) ? { unit: t.unit } : {}) } : undefined;
  const current = output.safeParse(rawBaseline).data;
  const baseline = readOutput(current);
  // A target can refer back to the preceding team total. Only inherit
  // its period when the two readings agree, the number is sourced and
  // the short target clause does not introduce a different time unit.
  const next = parsed.target;
  let target = readOutput(next);
  if (!target && baseline?.unit && next && next.period === baseline.period &&
      (!next.unit || next.unit === baseline.unit) && next.quote.length <= 240 &&
      !Object.values(period).some(p => p.test(next.quote)) && next.value > 0 && next.value <= 1_000_000 &&
      !/[$%]/.test(next.quote) && shareable.includes(next.quote) &&
      amount(task.toLowerCase(), next.quote) === next.value) {
    const start = task.indexOf(baseline.quote) + baseline.quote.length;
    if (hasOutputValue(task, next.quote, next.value, start) ||
        (!/\d/.test(next.quote) && task.indexOf(next.quote, start) >= start))
      target = { ...next, unit: baseline.unit };
  }
  // The same count can have different names in two clauses. Only share a
  // noun when both readings agree and at least one source uses it literally.
  if (baseline && target && current?.unit && current.unit === parsed.target?.unit) {
    const shared = baseline.unit ?? target.unit;
    if (shared) baseline.unit = target.unit = shared;
  }
  const capacity = readCapacity(shareable, rawCapacity, target);
  const { metrics, quotes } = readMeasures(shareable, rawMetrics, label => line.safeParse("Measure is " + label).success);
  // Share only the owner's excerpts, never generated descriptions or wages.
  const priorityQuote = typeof priority === "string" && priority.length >= 4 && priority.length <= 240 &&
    shareable.includes(priority) && parsed.goal !== "unknown" ? priority : undefined;
  if (priorityQuote) facts.constraints = [...new Set([priorityQuote, ...facts.constraints])].slice(0, 12);
  const inputs = basisSchema.safeParse(rawBasis).data;
  const staffing = [basis?.people ? inputs?.crewNow?.quote : null, basis?.after ? inputs?.crewAfter?.quote : null, inputs?.weeklyHours, inputs?.dailyHours, inputs?.daysPerWeek, inputs?.shiftHours, inputs?.shiftsPerWeek]
    .filter((q): q is string => !!q && q.length <= 150 && /[a-z]/i.test(q) && !hasMoney(q));
  const quantities = [baseline?.quote, target?.quote, ...(capacity?.quotes ?? []), ...quotes, ...staffing, ...facts.quantities]
    .filter((s): s is string => !!s && s.length >= 2 && shareable.includes(s));
  facts.quantities = [...new Set(quantities)].slice(0, 12);
  // Isolate optional prose. An unsafe sentence cannot erase a sound assessment.
  const focus = readFocus(task, rawFocus);
  // Prose cannot supply quantities. A single slot can reference the same
  // sourced throughput that drives the calculator and private requirements.
  // A verified count without a noun still shows the owner's number.
  const volume = baseline
    ? baseline.value.toLocaleString("en-US", { maximumFractionDigits: 3 }) + (baseline.unit ? " " + baseline.unit : "") + " per " + baseline.period
    : "your current volume";
  // The model is told to write no figures. When it repeats one of the owner's
  // own plain numbers, such as a start time, keep the sentence: check the text
  // with those tokens masked. Invented numbers and any amount of money still
  // remove the field.
  // A grouped number or a percentage counts whole: 1,800 is never 1 or 800, and
  // 60% is never a plain 60.
  const plain = (token: string) => token.endsWith("%")
    ? new RegExp("(?<![\\d.,$])" + token.replace(/[.,]/g, "\\$&")).test(shareable)
    : new RegExp("(?<![\\d.,$])" + token.replace(/[.,]/g, "\\$&") + "(?![\\d%]|[.,]\\d)").test(shareable);
  // Money and contact screening read the original words. Masking applies
  // to the digit rule alone, so a repeated number can never carry a price.
  const sound = (text: string) => screened(text) && !hasMoney(text) &&
    line.safeParse(text.replace(/\d+(?:,\d{3})*(?:\.\d+)?%?/g, token => plain(token) ? "N" : token)).success;
  // One unsafe sentence costs that sentence, not the paragraph around it.
  const explain = (text: string | null) => {
    if (typeof text !== "string") return undefined;
    const kept = sound(text) ? text : text.split(/(?<=[.!?])\s+/).filter(s => s.trim() && sound(s)).join(" ");
    return kept ? kept.trim().replaceAll("{volume}", volume) : undefined;
  };
  // "An arm could pack boxes for {volume}" turns the site's count into
  // an unsupported robot rate. Attribute it separately before substitution.
  const approach = explain(parsed.approach?.replace(
    /^((?:an? |the )?(?:robot(?:ic arm)?|arm|machine|gripper) (?:can|could|might) [^.!?{}]+?) (?:for|at) \{volume\}(?=[,.]|$)/i,
    (_sentence, action: string) => baseline ? "Your team handles {volume}. " + action : action,
  ) ?? null);
  const limitation = explain(parsed.limitation ?? null);
  // A proposed notification sentence may include an amount or contact.
  // Preserve the sourced constraint without exposing the rejected sentence.
  const limit = basis?.maximum && basis.setupMaximum ? "service and installation limits"
    : basis?.maximum ? "service limit" : basis?.setupMaximum ? "installation limit" : null;
  const match = explain(parsed.match)?.replace(/^(?:we[’']ll look for a provider that can|(?:your bar:\s*)?a robot that can)\s+/i, "").replace(/[.?!]+$/, "")
    .replace(/^[A-Z](?=[a-z])/, first => first.toLowerCase()) ||
    (focus && limit && !parsed.uncertain ? `help with ${focus} within your ${limit}` : undefined);
  const selectedVerdict = decision.shape.verdict.safeParse(rawVerdict).data;
  const related = parsed.related && !!evidence[parsed.kind];
  const verdict = selectedVerdict && (parsed.uncertain || !approach ||
    (selectedVerdict === "likely" && !related && !demoId) ? "unclear" : selectedVerdict);
  // Anchor both phrases in the wage-free job, never a video or another review.
  const phrase = (value: unknown, max: number) => {
    const label = readFocus(shareable, value);
    return label && label.length <= max && !/[{}.!?;:]/.test(label) ? label : undefined;
  };
  const scopeLabel = verdict && !parsed.uncertain ? phrase(scope, 48) : undefined;
  const outcome = verdict && !parsed.uncertain && match && parsed.goal !== "unknown" ? phrase(benefit, 84) : undefined;
  const edit = invitation.safeParse(rawInvitation).data?.edited;
  const invitationText = edit && match && verdict && verdict !== "unclear" && !limit && parsed.goal !== "unknown"
    ? readInvitation(shareable, edit) : undefined;
  // Only a current report about a specific step or a reviewed demonstration
  // can support a near-term outlook. A delivery date is never a model output.
  const progress = decision.shape.progress.safeParse(rawProgress).data;
  const citedStep = progress?.stepQuote.trim().toLowerCase();
  const supported = demoId || (progress && evidence[progress.kind] && citedStep &&
    facts.steps.some(s => s.toLowerCase() === citedStep) && !facts.future.some(s => s.toLowerCase().includes(citedStep)));
  const future = match && !parsed.uncertain && (rawVerdict === undefined ||
    (supported && (verdict === "partial" || verdict === "not_yet"))) ? explain(parsed.outlook ?? null) : undefined;
  const outlook = future && !/\d|\b(?:will|guaranteed|within|months?|years?|weeks?|by next)\b/i.test(future) ? future : undefined;
  const result = { focus, approach, limitation, match, ...(outlook ? { outlook } : {}), question: explain(parsed.question) ?? null };
  if (!focus && !approach && !limitation && !facts.steps.length && !parsed.uncertain)
    throw new Error("Missing assessment");
  if (answered && (!parsed.uncertain || result.question?.toLowerCase() === answered.follow.question.toLowerCase()))
    result.question = null;
  // Sol selects the work site. Accept only a state token actually present in the
  // screened description. A null selection must override any local keyword guess.
  const quoted = parsed.siteState?.trim();
  const code = usStateCodeOf(quoted);
  // People type a state name in any case. A two-letter code keeps its case,
  // since "in", "or" and "me" are also words.
  const siteState = code && quoted && new RegExp("\\b" + quoted + "\\b", quoted.length > 2 ? "i" : "").test(task)
    && (quoted.length > 2 || quoted === code) ? code : null;
  const siteCity = siteState && quoted ? readSiteCity(shareable, rawCity, quoted) : undefined;
  if (flags) {
    if (rawBaseline && !baseline) flags.add("baseline");
    if (next && !target) flags.add("target");
    if (rawCapacity && !capacity) flags.add("capacity");
    if (Array.isArray(rawMetrics) && rawMetrics.length > metrics.length) flags.add("metric");
    if (quoted && !siteState) flags.add("state");
    if (rawBasis && !inputs) flags.add("basis");
    if (inputs?.hourlyWage && !basis?.pay) flags.add("wage");
    if ((inputs?.hourlyLimit || inputs?.itemLimit) && !basis?.maximum) flags.add("service_limit");
    if (inputs?.installationLimit && !basis?.setupMaximum) flags.add("setup_limit");
    if ((inputs?.weeklyHours || (inputs?.dailyHours ? inputs.daysPerWeek : inputs?.shiftHours && inputs.shiftsPerWeek)) && !basis?.weekHours)
      flags.add("weekly_hours");
    if (!parsed.uncertain) {
      if (!approach) flags.add("approach");
      if (parsed.limitation && !limitation) flags.add("limitation");
      if (!match && (posting || Object.hasOwn(review, "match"))) flags.add("match");
    }
  }
  return { ...result, ...(work ? { firstRobot: { ...work, variation: [...new Set(work.variation)], finish: [...new Set(work.finish)] } } : {}), ...(verdict ? { verdict } : {}), ...(scopeLabel ? { scope: scopeLabel } : {}),
    ...(invitationText ? { invitation: invitationText } : {}), ...(outcome ? { benefit: outcome } : {}),
    ...(siteCity ? { siteCity } : {}), ...(capacity ? { capacity } : {}), ...(basis ? { basis } : {}), ...(demoId ? { demoId } : {}), metrics, priorityQuote, ...readVisual(task, graphic), siteState, related, ...(target ? { target } : {}), ...(baseline ? { baseline } : {}), kind: parsed.kind, goal: parsed.goal === "unknown" ? undefined : parsed.goal,
    ...(preferences ? { preferences } : {}), facts, uncertain: parsed.uncertain };
}
