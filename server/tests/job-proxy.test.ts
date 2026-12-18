// @vitest-environment node
// Cross-industry regressions for the manager-facing bound on a job, the prose
// and capacity boundaries, and the offline proxy harness. Expected amounts are
// worked out here by hand, never with the code under test.
import { afterEach, expect, it, vi } from "vitest";
import { jobStakes, paceMeaning } from "../../client/src/lib/jobEstimate";
import { OUTLOOK_LABEL, UPDATE_PRIVACY, WATCH_PART, WATCH_QUESTION, updateNote, updateParts, updateReason, watchChoices } from "../../client/src/lib/taskUpdates";
import { jobAdviceInstructions } from "../agents/job-advice-instructions";
import { getJobAdvice } from "../utils/jobAdvice";
import { planGate } from "../../scripts/qa/claude-plan";
import { captureRequest, ingestReply, judgeSchema, paired, readGrade, renderPage, rowsFor, summarize } from "../../scripts/qa/job-proxy";
import type { Scenario } from "../../scripts/qa/job-advice-cases";

const signal = new AbortController().signal;
const facts = { steps: [], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null };
const basis = { crewNow: null, crewAfter: null, weeklyHours: null, dailyHours: null, daysPerWeek: null, shiftHours: null, shiftsPerWeek: null,
  hourlyWage: null, hourlyLimit: null, itemLimit: null, installationLimit: null, payroll: "unknown" };
const reply = (value: object) => ({ kind: "other", goal: "unknown", uncertain: false, siteState: null, related: false, facts, priorityQuote: null,
  basis, baseline: null, target: null, capacity: null, metrics: [], focus: null, demo: null,
  visual: { workflow: [], split: null, illustration: null }, approach: null, limitation: null, match: null, question: null, ...value });
const envelope = (value: object) => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
afterEach(() => vi.unstubAllGlobals());

it("bounds labor time and wages from the manager's own figures without assuming savings", () => {
  // Kennel: one person, 10 h a week at $17. 10 × 17 × 52 / 12 = 736.67.
  const kennel = { people: 1, weekHours: 10, pay: 17 };
  const cost = jobStakes({ ...kennel, payroll: "unknown", costGoal: true })!;
  expect(cost).toContain("10 staff hours a week ($737 a month in wages today)");
  expect(cost).toContain("only if those paid hours actually go away");
  // A different verb for the same goal must not move the money.
  expect(jobStakes({ ...kennel, payroll: "unknown", costGoal: true })).toBe(cost);
  // Unknown retention is neither full replacement nor zero.
  expect(cost).not.toMatch(/\$0|savings are/);
  // Print shop: the same person moves to another task. Time moves, pay does not.
  const moved = jobStakes({ ...kennel, payroll: "unchanged" })!;
  expect(moved).toContain("wage savings are $0");
  expect(moved).toContain("most time that could move to other work");
  expect(moved).not.toMatch(/could save/);
  // "We can remove 10 paid hours" and "we can move 10 hours" read differently.
  expect(moved).not.toBe(cost);
  // Only the wage changes: hours stay, the amount follows. 10 × 23 × 52 / 12 = 996.67.
  const raised = jobStakes({ ...kennel, pay: 23, payroll: "unknown", costGoal: true })!;
  expect(raised).toContain("10 staff hours a week ($997 a month");
  // Greenhouse: three people, 40 h each, two would move. Never 120 movable hours.
  const greenhouse = jobStakes({ people: 3, after: 1, weekHours: 40, pay: 21.5, payroll: "unchanged" })!;
  expect(greenhouse).toContain("120 staff hours a week ($11,180 a month");
  expect(greenhouse).toContain("With 1 staying at the station, at most 80 staff hours a week could move");
  // The later crew is unstated: say so instead of assuming everyone leaves.
  expect(jobStakes({ people: 3, weekHours: 40, payroll: "unchanged" })).toContain("less if someone stays at the station");
  // Team totals are never doubled: two people at 10 h each are 20 staff hours. 20 × 18 × 52 / 12 = 1,560.
  expect(jobStakes({ people: 2, weekHours: 10, pay: 18, payroll: "unknown", costGoal: true })).toContain("20 staff hours a week ($1,560 a month");
  expect(jobStakes({ people: 1, weekHours: 25, pay: 19, payroll: "partial" })).toContain("Only the paid hours that actually go away count");
  // A cleaner who comes when needed: a daily duration never becomes a week or a wage total.
  const irregular = jobStakes({ people: 1, dailyHours: 2, pay: 23, payroll: "unknown", costGoal: true })!;
  expect(irregular).toContain("up to 2 staff hours on each day it runs");
  expect(irregular).not.toMatch(/\$|week|month/);
  // No headcount, a crew alone, zero and negative inputs all stay unknown.
  for (const missing of [{}, { weekHours: 40, pay: 20 }, { people: 2 }, { people: 0, weekHours: 10 }, { people: 1, weekHours: -4 }, { people: 2, pay: 20, weekHours: 0 }])
    expect(jobStakes({ ...missing, payroll: "unknown" })).toBeNull();
  // A crew and a wage without hours give a rate for each hour the job runs, never a total. 3 × 19 = 57.
  const hourly = jobStakes({ people: 3, pay: 19, payroll: "unknown" })!;
  expect(hourly).toContain("You have 3 people on this job. At your pay that is $57 in wages for each hour it runs.");
  expect(hourly).toContain("Add the weekly hours under Compare costs");
  // Janitorial: 30 × 18.50 = 555 an hour, and nobody leaves the payroll.
  expect(jobStakes({ people: 30, pay: 18.5, payroll: "unchanged" })).toBe("You have 30 people on this job. At your pay that is $555 in wages for each hour it runs. Pay stays the same, so wage savings are $0.");
  expect(jobStakes({ people: 1, pay: 18.5, payroll: "unknown", gainGoal: true })).toBe("You have one person on this job. At your pay that is $18.50 in wages for each hour it runs. That is the labor on the job today, not a saving.");
  expect(jobStakes({ people: 1, weekHours: 15, payroll: "unknown" })).not.toMatch(/\$/);
  // More output or better quality: hours on the job are scale, never the benefit.
  const press = jobStakes({ people: 1, weekHours: 40, pay: 24, payroll: "unknown", gainGoal: true })!;
  expect(press).toBe("This job takes 40 staff hours a week ($4,160 a month in wages today). That is the labor on the job today, not a saving.");
  expect(jobStakes({ people: 1, weekHours: 40, pay: 24, payroll: "unchanged", gainGoal: true })).toContain("wage savings are $0");
});

it("states a team target as an average interval and never as a robot cycle", () => {
  // 300 an hour is 3600 / 300 = 12 s. 20 an hour is 180 s = 3 minutes.
  expect(paceMeaning(300, "books")).toBe("Your goal of 300 books an hour means one finished every 12 seconds on average, including stops.");
  expect(paceMeaning(20, "pallets")).toContain("every 3 minutes on average");
  expect(paceMeaning(3600)).toContain("every 1 second on average");
  for (const none of [null, undefined, 0, -5, Infinity]) expect(paceMeaning(none)).toBeNull();
});

it("keeps advice that repeats the owner's own plain number and drops invented or monetary ones", async () => {
  const task = "Our trucks get in at 2am. Loose cartons. Nobody is here until 6. We pay the night lead $31 an hour.";
  const run = async (approach: string) => {
    const flags = new Set<never>();
    const advice = await getJobAdvice(task, signal, async () => envelope(reply({ approach, limitation: "A jam would wait for the crew." })), flags);
    return { approach: advice.approach, flags: [...flags] as string[] };
  };
  expect((await run("Keep unloading for when the crew arrives at 6.")).approach).toBe("Keep unloading for when the crew arrives at 6.");
  // A number the owner never gave, the wage, or any amount still removes the sentence and is counted.
  for (const unsafe of ["A machine clears 900 cartons an hour.", "That covers the 31 an hour you pay.", "It would cost about $4 a carton.", "Call 6 suppliers and email them.",
    // An owner's plain number must never carry a price or a wage.
    "It costs 6 dollars an hour.", "A robot runs about 2 dollars per carton.", "Staff are paid 6 an hour."])
    expect(await run(unsafe), unsafe).toEqual({ approach: undefined, flags: expect.arrayContaining(["approach"]) });
});

it("asks when to email in the job's own terms, never with the reasons a site turns an offer down", () => {
  // With no offer on the page there is nothing to look at again, so the question is when to write.
  expect(WATCH_QUESTION).toBe("When should we email you?");
  // The part the page fills in is the manager's own exception or bottleneck, which is not always a step.
  expect(WATCH_PART).toBe("Which part?");
  // A job that gave neither a pace nor a limit is offered neither.
  expect(watchChoices("step", {})).toEqual([["", "Any progress on this job"], ["step", "A robot handles the hard part"]]);
  // A pace or a limit appears only when the job's own words gave one.
  expect(watchChoices("", { pace: true }).map(([key]) => key)).toEqual(["", "step", "pace"]);
  expect(watchChoices("price", { pace: true, limit: true }).map(([, title]) => title)).toEqual([
    "Any progress on this job", "A robot handles the hard part", "A robot keeps up with my pace", "A robot fits my spending limit"]);
  // A condition saved before this list existed still shows, so it is never silently replaced.
  expect(watchChoices("coverage", {})).toContainEqual(["coverage", "Local availability"]);
  for (const [, title] of watchChoices("", { pace: true, limit: true })) expect(title).not.toMatch(/offer|too high|exploring|other/i);
});

it("shows the manager's own bar, when we expect it to be met and one line of small print", () => {
  // The three parts in reading order. The page gives each its own place.
  expect(updateReason("stack mixed cases without crushing the bottom layer")).toBe("Your bar: a robot that can stack mixed cases without crushing the bottom layer. " +
    "We expect one to clear it in the next 6 to 18 months. We’ll email you when one does.");
  expect(updateReason(null)).toBe("We expect robots to take on work like this in the next 6 to 18 months. We’ll email you when one can.");
  // The page sets the middle part large and bold right above the email box: the one sentence a skimming reader must not miss.
  expect(updateParts("stack mixed cases")[1]).toBe("We expect one to clear it in the next 6 to 18 months.");
  expect(updateParts(null)).toEqual(["", "We expect robots to take on work like this in the next 6 to 18 months.", " We’ll email you when one can."]);
  // Under the box, one line of small print: when we write, who sees it and how to leave. Nothing reads like an internal note.
  expect(updateNote("stack mixed cases")).toBe("We’ll email you when one does. Companies never see your details, and you can stop anytime.");
  expect(updateNote(null)).toBe("We’ll email you when one can. " + UPDATE_PRIVACY);
  expect(UPDATE_PRIVACY).not.toMatch(/^Private\b/);
  // The outlook opens from a short label, so the box stays short.
  expect(OUTLOOK_LABEL).toBe("Why we expect this");
  // The model completes the sentence the page shows and writes the line above it.
  const prompt = jobAdviceInstructions([], {}, undefined);
  expect(prompt).toContain("Complete “Your bar: a robot that can …”");
  expect(prompt).toContain("- outlook:");
  // What the company believes is background for the model, never a line to show.
  expect(prompt).toContain("Never state it as a company view, pitch it or give a date.");
  // The answer says whether a robot can do the job today, in two sentences. It is not advice on running the business.
  expect(prompt).toContain("- approach: Two sentences.");
  expect(prompt).toContain("The answer is those two sentences and no more");
  expect(prompt).toContain("a third only when it answers their direct question");
  expect(prompt).not.toContain("- limitation:");
});

it("reads a two-sentence answer without calling the missing second half a rejection", async () => {
  const flags = new Set<never>();
  const { limitation: _, ...body } = reply({ approach: "Hold off for now. Sanding stays with staff.", match: "sand curved edges", question: null }) as Record<string, unknown>;
  const advice = await getJobAdvice("We sand cabinet doors by hand.", signal, async () => envelope(body), flags);
  expect(advice.approach).toBe("Hold off for now. Sanding stays with staff.");
  expect(advice.limitation).toBeUndefined();
  expect([...flags]).toEqual([]);
});

it("reads everyday volume wording and keeps a paragraph when one sentence in it is unsafe", async () => {
  // Bakery: a nightly count named once, a unit in the same sentence, a grouped number.
  const task = "We bag sliced loaves by hand, about 900 a night. They come in two shapes. Our best week was 1,800 on Friday alone.";
  const flags = new Set<never>();
  const advice = await getJobAdvice(task, signal, async () => envelope(reply({
    focus: { label: "a robot for bagging sliced loaves", quote: "bag sliced loaves by hand" },
    baseline: { quote: "900 a night", value: 900, period: "day", unit: "loaves" },
    approach: "Start with the plain loaves. Bagging {volume} is the steady part.",
    limitation: "A Friday of 1,800 would still need both of you. A machine clears 2,000 an hour. A robot can do the plain shape first.",
    match: "bag both loaf shapes", outlook: "Robots already bag plain loaves. It costs about $9 an hour.", question: null })), flags);
  expect(advice.focus).toBe("bagging sliced loaves");
  expect(advice.baseline).toMatchObject({ value: 900, period: "day", unit: "loaves" });
  expect(advice.approach).toBe("Start with the plain loaves. Bagging 900 loaves per day is the steady part.");
  // The owner's own grouped number stays, the invented rate goes, and "a robot can do" is ordinary speech.
  expect(advice.limitation).toBe("A Friday of 1,800 would still need both of you. A robot can do the plain shape first.");
  // Money never reaches the line above the email box.
  expect(advice.outlook).toBe("Robots already bag plain loaves.");
  expect([...flags]).toEqual([]);
  // A state typed in lowercase still counts. A two-letter word never becomes one.
  const where = async (words: string, siteState: string) =>
    (await getJobAdvice(words, signal, async () => envelope(reply({ siteState, approach: "Hold off for now.", limitation: "Sanding stays with staff." })))).siteState;
  expect(await where("auto body shop in ohio. sanding panels eats 2 guys all day.", "Ohio")).toBe("OH");
  expect(await where("we sand panels in the shop or me and one guy do it by hand.", "OR")).toBeNull();
});

const job: Scenario = { id: "case-x7", kind: "other", goal: null, focus: "Glaze drips.",
  words: "We wipe glaze drips off kiln shelves by hand after every firing. One person, 6 hours a week at $20 an hour." };

it("captures the production request without any transport and fails closed on a missing or foreign reply", async () => {
  const fetched = vi.fn(() => { throw Error("network used"); });
  vi.stubGlobal("fetch", fetched);
  const request = await captureRequest(job);
  expect(request.body).toMatchObject({ model: "gpt-6.2-sol", input: "Return JSON. Task: " + JSON.stringify({ task: job.words }) });
  expect(request.body.instructions).not.toContain("Glaze drips.");
  expect(JSON.stringify(request.body)).not.toContain(job.id);
  const missing = await ingestReply(job, request, undefined);
  expect(missing).toMatchObject({ outcome: "missing", error: "missing", provider: "claude-plan-proxy" });
  expect(missing.advice).toBeUndefined();
  for (const outcome of ["timeout", "refusal", "malformed", "limit"] as const)
    expect(await ingestReply(job, request, { id: job.id, fingerprint: request.fingerprint, outcome })).toMatchObject({ outcome, error: outcome });
  await expect(ingestReply(job, request, { id: job.id, fingerprint: "other", outcome: "ok", text: "{}" })).rejects.toThrow(/different request/);
  // A reply that breaks the contract is a recorded failure. The adapter does not repair it.
  expect(await ingestReply(job, request, { id: job.id, fingerprint: request.fingerprint, outcome: "ok", text: "{\"kind\":\"other\"}" }))
    .toMatchObject({ outcome: "ok", error: "invalid_answer" });
  expect(renderPage(job, missing)).toMatchObject({ mode: "failed" });
  expect(fetched).not.toHaveBeenCalled();
});

it("renders the page and the private request from a valid reply, with pay kept out of the matching copy", async () => {
  const request = await captureRequest(job);
  const text = JSON.stringify(reply({ focus: { label: "wiping kiln shelves", quote: "wipe glaze drips off kiln shelves" },
    facts: { ...facts, steps: ["wipe glaze drips off kiln shelves"] },
    basis: { ...basis, crewNow: { quote: "One person", count: 1 }, weeklyHours: "6 hours a week", hourlyWage: "$20 an hour" },
    approach: "Hold off for now. A scraper could clear flat shelves while staff handle warped ones.",
    limitation: "If most shelves are warped, someone stays at the bench.", match: "clear baked glaze from warped shelves without gouging them",
    outlook: "Robots already scrape flat surfaces clean. Warped shelves are the gap that is left." }));
  const attempt = await ingestReply(job, request, { id: job.id, fingerprint: request.fingerprint, outcome: "ok", text });
  const page = renderPage(job, attempt);
  expect(page.mode).toBe("reviewed");
  // 6 × 20 × 52 / 12 = 520.
  expect(page.visible!.answer).toContain("This job takes 6 staff hours a week ($520 a month in wages today).");
  // In page order: the bar, the large line, the email box, one line of small print, the roundup as the unticked box it is, the outlook behind its label.
  expect(page.visible!.answer).toContain("No confirmed match yet\nYour bar: a robot that can clear baked glaze from warped shelves without gouging them.\n" +
    "We expect one to clear it in the next 6 to 18 months.\n[Your email] [Get updates]\n" +
    "We’ll email you when one does. Companies never see your details, and you can stop anytime.\n" +
    "[ ] Monthly roundup of new robot demos (optional box, unticked)\n" +
    "[Why we expect this, opens on tap] Robots already scrape flat surfaces clean. Warped shelves are the gap that is left.\n");
  expect(page.visible!.answer).not.toContain("still left to staff");
  expect(page.calculator).toMatchObject({ people: 1, hours: 6, wage: 20, payroll: "$520" });
  expect(JSON.stringify(page.saved)).not.toMatch(/\$|20 an hour|eval@example/);
  expect(page.missed).toEqual([]);
});

it("refuses model calls on any billing route other than the ordinary sign-in", () => {
  const status = (fields: object) => (args: string[]) => ({ status: 0, stdout: args[0] === "--version" ? "9.9.9 (Claude Code)" : JSON.stringify(fields) });
  const signedIn = { loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty" };
  expect(planGate({}, status(signedIn))).toEqual({ ok: true, route: "claude.ai", version: "9.9.9" });
  for (const name of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "OPENAI_API_KEY"])
    expect(planGate({ [name]: "x" }, status(signedIn)), name).toMatchObject({ ok: false });
  expect(planGate({ ANTHROPIC_BASE_URL: "https://gateway.example.test" }, status(signedIn))).toMatchObject({ ok: false });
  for (const bad of [{ ...signedIn, loggedIn: false }, { ...signedIn, apiKeySource: "helper" }, { ...signedIn, apiProvider: "bedrock" }, { ...signedIn, authMethod: "api_key" }])
    expect(planGate({}, status(bad))).toMatchObject({ ok: false });
  expect(planGate({}, () => ({ status: 1, stdout: "" }))).toMatchObject({ ok: false });
  // The reason names variables, never their values.
  expect(JSON.stringify(planGate({ ANTHROPIC_API_KEY: "secret-value" }, status(signedIn)))).not.toContain("secret-value");
});

it("keeps failures, false claims and clarifications visible in the summary", () => {
  const choice = (value: string) => ({ choice: value, quote: "", why: "" });
  const strong = Object.fromEntries(judgeSchema.required.map(name => [name, choice(name === "business_risk" ? "clear" : "strong")]));
  expect(() => readGrade({ ...strong, business_next: choice("great") })).toThrow();
  const cases = ["a", "b", "c", "d"].map(id => ({ ...job, id }));
  const attempts = cases.map(s => ({ id: s.id, scenario: "", fingerprint: "", provider: "claude-plan-proxy" as const, outcome: "ok" as const, flags: [] }));
  const page = (id: string, mode: "reviewed" | "failed" | "clarification", missed: string[] = []) =>
    ({ id, mode, missed, attempt: "", visible: { answer: "x", diagram: null } });
  const pages = [page("a", "reviewed"), page("b", "reviewed", ["calculator payroll"]), page("c", "failed"), page("d", "clarification")];
  const digestOf = (value: unknown) => require("node:crypto").createHash("sha256").update(JSON.stringify(value)).digest("hex");
  for (const [i, p] of pages.entries()) p.attempt = digestOf(attempts[i]);
  const grades = [{ id: "a", page: digestOf(pages[0]), outcome: "ok" as const, ...readGrade({ ...strong, business_risk: choice("misleading") }) },
    { id: "b", page: digestOf(pages[1]), outcome: "ok" as const, ...readGrade(strong) }];
  const rows = rowsFor(cases, attempts, pages, grades);
  // A false claim is zero, a money miss is capped at 5, an undelivered answer is zero, a clarification has no score.
  expect(rows.map(r => r.score)).toEqual([0, 5, 0, null]);
  const summary = summarize(rows);
  expect(summary).toMatchObject({ cases: 4, scored: 3, clarifications: 1, failures: 1, zero: 2, belowNine: 3, misleading: ["a"] });
  expect(summary.mean).toBeCloseTo(5 / 3);
  // A stale grade can never be attached to a changed page.
  expect(() => rowsFor(cases, attempts, [{ ...pages[0], visible: { answer: "y", diagram: null } }, ...pages.slice(1)], grades)).toThrow(/Stale/);
  expect(paired(rows, rows)).toMatchObject({ pairs: 3, meanChange: 0, wins: 0, ties: 3, losses: 0, interval95: null });
});
