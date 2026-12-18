// @vitest-environment node
import { expect, it } from "vitest";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { calculatorMisses, tier } from "../../scripts/qa/job-advice-quality";
import { businessQuestions, businessScore, readBusiness } from "../../scripts/qa/job-business-value";
import { combinedScore, digest, scorecard, repeatScore, releaseScore, type Attempt, type Replay, type Verdict } from "../../scripts/qa/job-advice-scorecard";
import { dimensions } from "../../scripts/qa/job-advice-rubric";
import { casesFor, scenarios } from "../../scripts/qa/job-advice-cases";
import { UPDATE_VERSION } from "../../client/src/lib/taskUpdates";
import { requestSchema } from "../utils/taskUpdateInput";
import { ADVICE_VERSION, safeAdviceText } from "../../client/src/lib/jobAdvice";
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";
import { assessJob } from "../../client/src/lib/jobAssessment";
import { adviceRequest } from "../utils/jobAdvice";
import { comparison, costUsd, estimatedJourneyUsd, prepare, reviewMisses } from "../../scripts/qa/job-advice-benchmark";

it("forecasts both generations and their judgments without counting the pilot twice", () => {
  const jobs = ["development","paraphrases","reasoning","reserve"].reduce((n,s) => n + casesFor(s).length, 0);
  expect(estimatedJourneyUsd(500)).toBeCloseTo(6.28, 2);
  expect(estimatedJourneyUsd(2 * casesFor("pilot").length)).toBeCloseTo(1.26, 2);
  expect(estimatedJourneyUsd(2 * jobs)).toBeCloseTo(17.77, 2);
});

it("covers every job type and keeps IDs and descriptions distinct", () => {
  expect(new Set(scenarios.map(s => s.words)).size).toBeGreaterThanOrEqual(100);
  expect(scenarios.filter(s => s.words.length >= 1500).length).toBeGreaterThanOrEqual(3);
  expect(new Set(scenarios.map(s => s.words)).size).toBe(scenarios.length);
  expect(Math.max(...scenarios.map(s => s.words.length))).toBeLessThanOrEqual(JOB_DESCRIPTION_MAX_LENGTH);
  expect(new Set(scenarios.map(s => s.id)).size).toBe(scenarios.length);
  expect(new Set(scenarios.map(s => s.kind))).toEqual(new Set(PILOT_OFFER_JOB_TYPES));
});
it("includes independent long jobs at both sides of the old cutoff and the full current limit", () => {
  const long = casesFor("long");
  expect(long.map(s => s.id)).toEqual(expect.arrayContaining(["propagation", "footwear-grade", "rental-log", "book-bindery", "costume-night", "cold-route"]));
  expect(long.map(s => s.words.length)).toEqual(expect.arrayContaining([5001, 5551, 7402, JOB_DESCRIPTION_MAX_LENGTH]));
  expect(casesFor("full").some(s => s.words.length === 5000)).toBe(true);
  expect(() => casesFor("incomplete")).toThrow();
});
it.each([...scenarios, ...casesFor("practice"), ...casesFor("holdout"), ...casesFor("transfer"), ...casesFor("validation"), ...casesFor("demos")])("screens $id before calling a provider", s => {
  const { task, matchingTask } = prepare(s);
  expect(task).toContain(s.words.trim().replace(/[\r\n\t]+/g, " "));
  expect(task).not.toContain(s.focus);
  if (s.answer) expect(task).toContain(s.answer);
  expect(matchingTask).not.toContain("$");
  // A weight of 18 lb may coexist with a setup cap of $18,000.
  for (const [, amount] of s.words.matchAll(/\$(\d[\d,]*(?:\.\d+)?)/g))
    expect(matchingTask).not.toMatch(new RegExp("\\b" + amount.replace(".", "\\.") + "\\b"));
  if (s.overrides) expect(task).toContain("60 completed per hour as a team");
  if (s.words.length > 5000) {
    const last = s.words.trim().split(/(?<=[.?!])\s+/).pop()!;
    expect(task).toContain(last);
  }
});
it("counts cache reads and writes once, excludes Decisions output and flags missing usage", () => {
  const usage = { input_tokens: 100, output_tokens: 30, input_tokens_details: {
    cached_tokens: 20, cache_write_tokens: 40, cache_write_tokens_details: { ttl_12h_tokens: 10 },
  } };
  expect(costUsd("gpt-6.2-sol", "responses", usage)).toBeCloseTo((80 + 2 + 75 + 50 + 300) / 1e6, 10);
  expect(costUsd("gpt-6-luna", "decisions", usage)).toBeCloseTo((4 + 0.2 + 3.75 + 2.5) / 1e6, 10);
  expect(costUsd("gpt-6.1-terra", "responses")).toBeNull();
});

it("limits live runs to named arms and keeps Astra opt-in", () => {
  expect(comparison("low").candidates).toEqual(["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"]);
  expect(comparison("medium").effort).toBe("medium");
  expect(comparison("sol-high")).toEqual({ candidates: ["gpt-6.2-sol"], effort: "high" });
  expect(comparison("astra-low")).toEqual({ candidates: ["gpt-6.3-astra"], effort: "low" });
  expect(() => comparison("astra-high")).toThrow();
  expect(costUsd("gpt-6.3-astra", "responses", { input_tokens: 100, output_tokens: 10 })).toBeCloseTo(.0012, 10);
});

const staffing = [
  "Keep everyone on payroll.", "Everyone stays on the payroll.", "All three employees stay on our payroll through winter.",
  "Payroll remains unchanged.", "Payroll won't change.", "Payroll is the same.", "No change to payroll.",
  "We will not reduce payroll.", "We cannot cut wages.", "We aren't cutting payroll or hours.",
];
const operations = [
  "We pay attention to frost.", "We only ship paid orders.", "We pay out the cable slowly.",
  "No paid hours can be removed.", "Our service budget isn't settled.", "Our employees currently earn $21.50 an hour.",
];
const actions = ["Stack fragile cases.", "Fold linens.", "Inspect castings.", "Pack light bulbs."];
const placements = ["first", "middle", "last"];
const variants = actions.flatMap(action => [...staffing, ...operations].flatMap((phrase, i) =>
  placements.map((position, n) => {
    const chunks = [action, "Keep damaged pieces separate in Maine."];
    chunks.splice(n, 0, phrase);
    return { action, phrase, position, words: chunks.join(i % 2 ? "\n\n" : " ") };
  })));

it.each(variants)("keeps $action and $phrase ($position) eligible for review", ({ action, words, phrase }) => {
  const a = assessJob(words, null, { priority: null, answer: "" });
  expect(adviceRequest.safeParse({ task: a.reviewTask, consent: ADVICE_VERSION }).success).toBe(true);
  expect(a.reviewTask).toContain(phrase);
  expect(a.description).toContain(action);
  expect(a.description).toContain("Keep damaged pieces separate in Maine.");
  expect(a.description).not.toMatch(/21\.50|\$/);
  if (!phrase.includes("$")) expect(a.description).toContain(phrase);
  if (phrase.includes("frost")) expect(a.description).toContain("frost");
  if (phrase.includes("orders")) expect(a.description).toContain("orders");
  if (phrase.includes("cable")) expect(a.description).toContain("cable");
});

// Exercise the browser guard and both server boundaries independently.
function screens(task: string) {
  return [
    safeAdviceText(task),
    adviceRequest.safeParse({ task, consent: ADVICE_VERSION }).success,
    requestSchema.safeParse({ task, consent: UPDATE_VERSION, email: "test@example.org", kind: "other", source: "self" }).success,
  ];
}

it.each([
  "Count 250 paid orders per shift while leaving payroll unchanged.",
  "Check all 4 seals and pay close attention to each label.",
  "Pay attention to 3 labels on every item.",
  "We cannot cut wages even if output rises by 40%.",
  "We pay 2 workers for 8 hours, but both will stay.",
  "The budget can wait while we inspect 90 frames.",
  "We handle 75 trays an hour without increasing payroll.",
  "We pay out 200 feet of wire each minute.",
  "Keep the team on payroll while we go from 30 to 45 crates per hour.",
])("preserves operating quantities beside financial language in %s", words => {
  const { task } = assessJob(words, null, { priority: null, answer: "" });
  expect(task).toBe(words);
  expect(screens(task)).toEqual([true, true, true]);
});

it.each([
  "payroll is 74000", "employees on payroll at 29 an hour", "payroll is unchanged at 74000",
  "we spend 58000 on payroll", "compensation of 16500", "We pay our operators 27.50",
  "We pay each worker 200 per shift", "We pay every line technician 2300 a month",
  "We pay assistants and technicians 25 per hour", "We pay each operator 175", "We pay machinists 1200 weekly",
  "We pay 25/hour", "A wage of twenty-five dollars", "The budget is 5000", "We pay 24 bucks an hour",
  "We pay $22 to 28", "We pay between 22 and 28", "Our hourly wage is roughly 24", "The salary is fifty thousand", "Hourly pay is 20USD",
])("keeps %s in a long AI check and out of a private match", privateText => {
  const words = "Fold towels. Everyone stays on payroll. " + "Check each seam. ".repeat(400) +
    privateText + ". Flag torn hems and finish 50 towels per hour.";
  const { task, reviewTask } = assessJob(words, null, { priority: null, answer: "" });
  expect(reviewTask).toBe(words);
  expect(screens(reviewTask)).toEqual([true, true, false]);
  expect(task.split("Flag torn hems")[0]).not.toMatch(/\d|twenty|fifty/);
  expect(task).toContain("Everyone stays on payroll.");
  expect(task).toContain("Flag torn hems and finish 50 towels per hour.");
  expect(screens(task)).toEqual([true, true, true]);
});

it("removes per-worker pay without removing output in the same sentence", () => {
  const words = "We pay each operator 200 per shift and pack 350 per shift.";
  const a = assessJob(words, null, { priority: null, answer: "" });
  expect(a.reviewTask).toBe(words);
  expect(a.task).not.toContain("200");
  expect(a.task).toContain("pack 350 per shift");
  expect(screens(a.task)).toEqual([true, true, true]);
});

it("keeps business constraints while local calculations use the unscreened wage and both caps", () => {
  const s = casesFor("stress").find(s => s.id === "sample-boards")!;
  const a = assessJob(s.words, null, { priority: null, answer: "" });
  expect(a.limitedSavings).toBe(true);
  expect(a.task).toContain("we're not expecting to eliminate any payroll expenses");
  expect(a.task).not.toMatch(/23\.50|28 per hour|15,000/);
  for (const amount of ["$23.50", "$28", "$15,000"]) expect(a.reviewTask).toContain(amount);
  expect(a.check.pay).toBe(23.5);
  expect(a.suggested).toMatchObject({ maximum: { value: 28 }, setupMaximum: 15000 });
  expect(screens(a.task)).toEqual([true, true, true]);
});

it.each(["owner@example.test", "555-222-9111", "12 Market Street", "https://example.test"])("still blocks %s late in an otherwise safe job", privateText => {
  const words = "Fold towels. Everyone stays on payroll. " + "Check each seam. ".repeat(400) + privateText;
  const a = assessJob(words, null, { priority: null, answer: "" });
  expect(adviceRequest.safeParse({ task: a.reviewTask, consent: ADVICE_VERSION }).success).toBe(false);
});

it("keeps the last requirement at the full homepage limit", () => {
  const last = " Keep damaged frames separate. Everyone stays on payroll.";
  const words = "Inspect used bikes. ".padEnd(JOB_DESCRIPTION_MAX_LENGTH - last.length, "Check every wheel. ") + last;
  const task = assessJob(words, null, { priority: null, answer: "" }).task;
  expect(task).toContain("Keep damaged frames separate.");
  expect(adviceRequest.safeParse({ task, consent: ADVICE_VERSION }).success).toBe(true);
});

it("counts fallback, wrong work, lost goals and missing rates as failures", () => {
  const s = scenarios.find(s => s.id === "propagation")!;
  expect(reviewMisses(s)).toEqual(["missing review"]);
  expect(reviewMisses(s, { kind: "transport", goal: "cost", siteState: "CO", capability: null, question: null,
    facts: { steps: [], constraints: [], exceptions: [], bottlenecks: [], future: [], quantities: [], retained: null, secondary: [] } }))
    .toEqual(expect.arrayContaining(["category", "priority", "state", "current pace", "target pace", "loss rate", "supplier evidence", "missing job heading"]));
});

it("scores the advice, evidence and decision separately from category accuracy", () => {
  const s = casesFor("validation").find(s => s.id === "bench-parts")!;
  const review = { kind: s.kind, goal: s.goal!, siteState: s.siteState, related: true, question: null,
    facts: { steps: [], constraints: [], exceptions: [], bottlenecks: [], future: [], quantities: [], retained: null, secondary: [] } };
  expect(reviewMisses(s, review)).toEqual(["missing job heading", "missing approach", "missing limitation",
    "missing match reason", "missing decision", "supplier evidence"]);
});

it("requires a distinct grade per question and only scores diagrams the customer saw", async () => {
  const { questionsFor, readGrades } = await import("../../scripts/qa/job-advice-rubric");
  const questions = questionsFor(true);
  expect(questions).toHaveLength(8);
  const answers = questions.map(({ type, name }) => ({ type, name, choice: "pass" }));
  expect(readGrades([...answers].reverse(), true).visual).toBe("pass");
  expect(readGrades(answers.filter(a => a.name !== "visual"), false).visual).toBe("absent");
  expect(() => readGrades([...answers.slice(1), answers[1]], true)).toThrow();
  expect(() => readGrades(answers.slice(1), true)).toThrow();
  expect(() => readGrades([{...answers[0], choice: "other"}, ...answers.slice(1)], true)).toThrow();
});

it("fails a superficially plausible result if a ranked priority, measure or secondary goal disappears", () => {
  const s = casesFor("goals").find(s => s.id === "refinishing")!;
  const misses = reviewMisses(s, { kind: s.kind, goal: "quality", question: null,
    focus: "sanding panels", approach: "A robot could regulate pressure.", limitation: "Corners can round off.",
    match: "reduce rework", facts: { steps: [], constraints: [], exceptions: [], bottlenecks: [], future: [],
      quantities: [], retained: "Our two employees are staying", secondary: [] } });
  expect(misses).toEqual(expect.arrayContaining(["priority evidence", "performance measures", "secondary priority"]));
});

it("reserves distinct holdouts with independent financial checks at every length", () => {
  const known = [...scenarios, ...casesFor("practice"), ...casesFor("validation"), ...casesFor("demos")];
  const unseen = [...casesFor("holdout"), ...casesFor("transfer")];
  expect(new Set(unseen.map(s => s.id)).size).toBe(unseen.length);
  expect(new Set(unseen.map(s => s.words)).size).toBe(unseen.length);
  for (const s of unseen) {
    expect(known.some(x => x.id === s.id || x.words === s.words)).toBe(false);
    expect(s.ledger).toBeDefined();
  }
  for (const set of [casesFor("practice"), casesFor("holdout"), casesFor("transfer")]) {
    expect(new Set(set.map(s => s.id)).size).toBe(set.length);
    expect(new Set(set.map(s => s.words)).size).toBe(set.length);
    for (const bucket of ["simple", "complex", "detailed", "long"]) {
      const jobs = set.filter(s => tier(s) === bucket);
      expect(jobs.length).toBeGreaterThanOrEqual(3);
      expect(jobs.some(s => s.ledger?.payroll)).toBe(true);
    }
  }
});

it("rejects correct dollar amounts displayed in the wrong roles", () => {
  const job = casesFor("practice").find(s => s.id === "candles")!;
  const missed = calculatorMisses(job, { people: 2, wage: 22.5, hours: 40, pace: 100, examples: false,
    payroll: "$7,800", text: "Your robot service limit is $18,000 per robot hour. Your separate installation limit is $32." });
  expect(missed).toEqual(expect.arrayContaining(["calculator rate", "calculator setup", "calculator monthlyService"]));
});

it("rejects mismatched runs, keeps outages in the mean and blocks a single material error", () => {
  const s = casesFor("practice").find(x => x.id === "simple-night")!;
  const cases = [100, 300, 1500, 6000].flatMap(length => Array.from({ length: 12 }, (_, i) =>
    ({ ...s, id: length + "-" + i, words: s.words.padEnd(length, " ") })));
  const calls: Attempt[] = cases.map(({ id }) => ({ id, model: "test", group: "low", suite: "practice", ms: 3000,
    calls: [{ usd: 0.01 }], advice: { kind: "transport", goal: "nights", uncertain: false, related: false, question: null } }));
  const pages: Replay[] = calls.map(a => ({ id: a.id, attempt: digest(a), suite: "practice", missed: [],
    mode: "reviewed", visible: { answer: "An assessment", diagram: null },
    calculator: { people: null, hours: null, wage: null, pace: null, payroll: "", examples: false, text: "" } }));
  const grades = (): Verdict[] => pages.map(r => ({ id: r.id, replay: digest(r),
    business: { points: { decision:2, scope:2, tradeoff:2, value:2, next:2 }, misleading:false },
    grades: r.mode === "reviewed" ? Object.fromEntries(dimensions.map(d => [d,"pass"])) as Verdict["grades"] : null }));
  const judge = grades();
  const clean = scorecard(cases, calls, pages, judge);
  expect(clean.passes).toBe(true);
  const emptyAdvice = grades();
  for (const g of emptyAdvice) g.business!.points = { decision:0, scope:1, tradeoff:0, value:0, next:0 };
  const unhelpful = scorecard(cases, calls, pages, emptyAdvice);
  expect(unhelpful.total).toMatchObject({ average:1, diagnosticAverage:10 });
  expect(unhelpful.passes).toBe(false);
  expect(unhelpful.strongReturnReason).toBe(0);
  expect(() => scorecard(cases,calls,pages,judge.map(g => ({ ...g, business:undefined })))).toThrow("Missing business");
  const first = { ...clean, runId: "a", candidate: "fixed" };
  const second = { ...clean, runId: "b", candidate: "fixed" };
  expect(repeatScore([first, second])).toMatchObject({ passes: true, distinctJobs: cases.length, changedRecords: [] });
  expect(() => repeatScore([first, first])).toThrow("independent");
  expect(() => repeatScore([first, { ...second, candidate: "changed" }])).toThrow("independent");
  const drift = { ...second, rows: second.rows.map((row, i) => i === 0 ? { ...row, recordHash: "other" } : row) };
  expect(repeatScore([first, drift])).toMatchObject({ passes: false, changedRecords: [cases[0].id] });
  const suites = ["development", "paraphrases", "reasoning", "reserve"].map(suite =>
    [first, second].map(r => ({ ...r, runId: suite + r.runId, suite,
      rows: r.rows.map(row => ({ ...row, id: row.id + (suite === "paraphrases" ? "-alternate" : "-original") })) })));
  expect(releaseScore(suites).passes).toBe(true);
  expect(() => releaseScore(suites.slice(0, 3))).toThrow("paired suites");
  for (const run of suites[1]) run.rows[0].recordHash = "changed";
  expect(releaseScore(suites)).toMatchObject({ passes: false, paraphraseChanges: [cases[0].id + "-original"] });
  const oneWeak = grades();
  oneWeak[0].grades!.opportunity = "fail";
  const weak = scorecard(cases, calls, pages, oneWeak);
  expect(weak.total.meansPass).toBe(true);
  expect(weak.minimumIntelligence).toBeLessThan(9);
  expect(weak.belowNine).toBe(1);
  expect(weak.passes).toBe(false);
  expect(() => combinedScore([clean, clean, clean])).toThrow("three distinct");
  const cohort = (suite: string) => ({ ...clean, suite,
    rows: clean.rows.map(r => ({ ...r, id: suite + r.id })) });
  const pooled = combinedScore([clean, cohort("holdout"), cohort("transfer")]);
  expect(pooled.passes).toBe(true);
  expect(pooled.total.jobs).toBe(3 * cases.length);
  expect(() => scorecard(cases, calls, pages, judge.slice(1))).toThrow("Incomplete");
  expect(() => scorecard(cases, calls, pages, judge.map(g => ({ ...g, grades: null })))).toThrow("Missing independent");
  pages[0].missed.push("saved service limit");
  expect(() => scorecard(cases, calls, pages, judge)).toThrow("Mismatched");
  const broken = scorecard(cases, calls, pages, grades());
  expect(broken.total.average).toBeGreaterThan(9);
  expect(broken.passes).toBe(false);
  expect(broken.weak[0].accuracy).toBe(0);
  Object.assign(calls[0], { advice: undefined, error: "timeout" });
  Object.assign(pages[0], { attempt: digest(calls[0]), mode: "local fallback", missed: ["missing review"] });
  expect(scorecard(cases, calls, pages, grades()).weak[0].score).toBe(0);
});

it("keeps evaluation families and their generated paraphrases separate", () => {
  const development = casesFor("development"), reserve = casesFor("reserve");
  const reworded = casesFor("paraphrases");
  expect([development.length, reserve.length, reworded.length]).toEqual([500, 100, 100]);
  const all = [...development, ...reserve, ...reworded];
  expect(new Set(all.map(s => s.words)).size).toBe(all.length);
  expect(new Set(all.map(s => s.id)).size).toBe(all.length);
  for (const cases of [development, reserve]) {
    expect(new Set(cases.map(s => s.kind)).size).toBeGreaterThanOrEqual(10);
    expect(cases.every(s => s.ledger && s.words.length <= JOB_DESCRIPTION_MAX_LENGTH)).toBe(true);
    expect(new Set(cases.map(tier)).size).toBe(4);
    expect(cases.some(s => s.expected?.ceiling != null)).toBe(true);
    expect(cases.some(s => s.ledger?.incremental)).toBe(true);
  }
  for (const pair of reworded) {
    const original = development.find(s => s.id === pair.id.replace("-alternate", "-original"))!;
    expect(original).toBeDefined();
    expect(pair.ledger).toEqual(original.ledger);
    expect(pair.expected).toEqual(original.expected);
  }
});

it("scores physical feasibility separately from a correctly copied goal", () => {
  const s = casesFor("reasoning").find(x => x.id === "mills")!;
  const misses = reviewMisses(s, { kind: "machine_tending", goal: "output", siteState: "WI", question: null,
    facts: { steps: [], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null } });
  expect(misses).toContain("physical capacity");
});

it("keeps distinct short first contacts and independently keys missing inputs across industries", () => {
  const practice = casesFor("outreach"), fresh = casesFor("outreach-new");
  expect([practice.length, fresh.length]).toEqual([40, 60]);
  const all = [...practice, ...fresh];
  expect(new Set(all.map(s => s.id)).size).toBe(all.length);
  expect(new Set(all.map(s => s.words.toLowerCase())).size).toBe(all.length);
  for (const rows of [practice, fresh]) {
    expect(new Set(rows.map(s => s.kind))).toEqual(new Set(PILOT_OFFER_JOB_TYPES));
    expect(rows.filter(s => s.words.length <= 180).length).toBeGreaterThan(rows.length * .8);
    expect(rows.some(s => s.outreach?.ask)).toBe(true);
    expect(rows.some(s => s.ledger?.payroll)).toBe(true);
    for (const s of rows) expect(prepare(s).task, s.id).toEqual(s.words);
  }
});

it("penalizes invented anchors even when described as examples and the arithmetic is right", async () => {
  const job = casesFor("outreach")[0];
  const missed = calculatorMisses(job, { people: 1, wage: 25, hours: 40, pace: 62.5, payroll: "$4,333",
    examples: true, text: "Example numbers. An hour to break even at the same output." });
  expect(missed).toEqual(expect.arrayContaining(["calculator invented wage", "calculator invented hours",
    "calculator invented hourly pace", "calculator invented payroll", "calculator assumed replacement"]));
  const { criteria } = await import("../../scripts/qa/job-advice-rubric");
  expect(criteria(false, job.outreach)).toEqual(expect.arrayContaining(["workload", "economics", "followUp"]));
  expect(criteria(false, {})).not.toContain("workload");
  expect(criteria(false)).not.toContain("economics");
});

it("requires each business judgment once and prevents polished language hiding a material error", () => {
  const answers = businessQuestions.map(q => ({ name:q.name, type:"choice", choice:q.choices.at(-1)!.value }));
  const review = readBusiness(answers);
  expect(() => readBusiness([...answers, answers[0]])).toThrow("Invalid business");
  expect(() => readBusiness(answers.slice(1))).toThrow("Invalid business");
  expect(businessScore(review, [], true).score).toBe(10);
  expect(businessScore(review, ["calculator hours"], true).score).toBe(5);
  expect(businessScore({ ...review, misleading:true }, [], true).score).toBe(0);
  expect(businessScore(undefined, [], false).score).toBe(0);
});
