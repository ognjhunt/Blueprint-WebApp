// @vitest-environment node
import { expect, it, vi } from "vitest";
import { ADVICE_VERSION, safeAdviceText } from "../../client/src/lib/jobAdvice";
import { privateWorkLogPath } from "../utils/blueprintWorkLogPrivacy";
vi.mock("../utils/durableDailyCaps", () => ({ consumeDailyCaps: vi.fn() }));
const { getJobAdvice, adviceRequest } = await import("../routes/job-advice");
const task = "One person packs pre-sorted T-shirts into mailers. We need 350 per shift without hiring.";
const signal = new AbortController().signal;
const limitation = "Clearing jams could take the operator away from feeding shirts.";
const question = "Which step takes the most time?";
/** What the request says as developer (the instructions) and as the user (the job), in the order the model reads them. */
const said = (request: { input: { role: string; content: string | { text: string }[] }[] }, role: "developer" | "user") =>
  request.input.filter(item => item.role === role).map(item => typeof item.content === "string" ? item.content : item.content.map(part => part.text).join("")).join("");
const instructionsOf = (request: Parameters<typeof said>[0]) => said(request, "developer");
const inputOf = (request: Parameters<typeof said>[0]) => said(request, "user");
const facts = { steps: [], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null };
const answer = (value: object) => ({ status: "completed", output: [
  { type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify({ kind: "packing_kitting", goal: "output", uncertain: false, siteState: null, related: true, facts, target: null, approach: null, match: null, ...value }) }] },
] });
it("only accepts the reviewed text and its separate current consent", () => {
  // No line is shown beside the button since 2026-12-29 (owner), under a version of its own.
  const body = { task, consent: "job-advice-2026-12-29.1" };
  expect(adviceRequest.safeParse(body).success).toBe(true);
  // The last line shown (2026-12-21): a page still open from then is taken.
  expect(adviceRequest.safeParse({ ...body, consent: "job-advice-2026-12-21.1" }).success).toBe(true);
  // The notice of the day before named the video outright: a page still open from then is taken, with or without one.
  expect(adviceRequest.safeParse({ ...body, consent: "job-advice-2026-12-20.1" }).success).toBe(true);
  expect(adviceRequest.safeParse({ ...body, consent: "job-advice-2026-12-20.1", video: "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11" }).success).toBe(true);
  // The version before it said "description and results", which still covers a check without a video: a page loaded before
  // the change is not turned away (owner, 2026-12-02: an earlier press stands while its words cover what happens).
  expect(adviceRequest.safeParse({ ...body, consent: "job-advice-2026-12-18.1" }).success).toBe(true);
  expect(adviceRequest.safeParse({ ...body, consent: "job-advice-2026-12-18.1", video: "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11" }).success).toBe(false);
  for (const patch of [{ consent: "job-advice-2026-12-17.2" }, { draft: {} }, { email: "t@example.test" }, { payAnHour: 28 }, { consent: undefined }])
    expect(adviceRequest.safeParse({ ...body, ...patch }).success).toBe(false);
  for (const term of ["owner@example.test", "555-222-9111", "12 Market Street", "https://site.test"])
    expect(safeAdviceText(task + " " + term), term).toBe(false);
  expect(privateWorkLogPath("/api/job-check?job=secret")).toBe("/api/job-check");
  // A video's id is the only key to it, so it never enters a request log.
  expect(privateWorkLogPath("/api/job-check/video/7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11")).toBe("/api/job-check/video/[id]");
  expect(privateWorkLogPath("/API/Job-Check/Video/7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11/?x=1")).toBe("/api/job-check/video/[id]");
  expect(privateWorkLogPath("/api/job-check/video")).toBe("/api/job-check/video");
});
it("takes an optional video by its id and quietly drops anything that is not one", () => {
  const body = { task, consent: ADVICE_VERSION };
  const video = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
  expect(adviceRequest.parse({ ...body, video }).video).toBe(video);
  for (const bad of ["../privateJobChecks/x", "", 7, null, { id: video }]) {
    const parsed = adviceRequest.safeParse({ ...body, video: bad });
    expect(parsed.success, String(bad)).toBe(true);
    expect(parsed.data?.video, String(bad)).toBeUndefined();
  }
});
it("hands what a video shows to the review as observations, apart from the task", async () => {
  const seen = "A person places glass jars into cartons from a moving belt.";
  const withVideo = vi.fn().mockResolvedValueOnce(answer({ limitation, question }));
  await getJobAdvice(task, signal, withVideo, undefined, undefined, seen);
  expect(inputOf(withVideo.mock.calls[0][1])).toBe("Return JSON. Task: " + JSON.stringify({ task, video: seen }));
  // The instructions say what the extra field is and that it is never the source of a quote or a figure. They never hold it.
  expect(instructionsOf(withVideo.mock.calls[0][1])).toContain("written by another model");
  expect(instructionsOf(withVideo.mock.calls[0][1])).toContain("must come from task");
  expect(instructionsOf(withVideo.mock.calls[0][1])).not.toContain(seen);
  // Without a video the request is what it was before videos existed: the same instructions, with nothing added.
  const plain = vi.fn().mockResolvedValueOnce(answer({ limitation, question }));
  await getJobAdvice(task, signal, plain);
  expect(inputOf(plain.mock.calls[0][1])).toBe("Return JSON. Task: " + JSON.stringify({ task }));
  expect(instructionsOf(plain.mock.calls[0][1])).not.toContain("written by another model");
  expect(instructionsOf(withVideo.mock.calls[0][1]).startsWith(instructionsOf(plain.mock.calls[0][1]))).toBe(true);
});
it("asks for the fixed instructions to be cached, and writes nothing the visitor typed to the cache", async () => {
  const call = vi.fn().mockResolvedValueOnce(answer({ limitation, question }));
  await getJobAdvice(task, signal, call);
  const request = call.mock.calls[0][1];
  // Top-level instructions are never read from the cache by this model; a developer message at the start of input is.
  expect(request).not.toHaveProperty("instructions");
  expect(request.prompt_cache_options).toEqual({ mode: "explicit", ttl: "30m" });
  expect(request.input.map((item: { role: string }) => item.role)).toEqual(["developer", "user"]);
  expect(request.input[0].content).toEqual([{ type: "input_text", text: instructionsOf(request), prompt_cache_breakpoint: { mode: "explicit" } }]);
  expect(JSON.stringify(request.input[0])).not.toContain("T-shirts into mailers");
  expect(JSON.stringify(request.input[1])).not.toContain("prompt_cache_breakpoint");
  // What varies between checks follows the cached block, still as the developer, so the block stays the same.
  const followUp = vi.fn().mockResolvedValueOnce(answer({ limitation, question: null }));
  await getJobAdvice(task + " Where do orders pile up? Sealing and labeling.", signal, followUp, undefined, undefined, "A person packs shirts.");
  const varied = followUp.mock.calls[0][1];
  expect(varied.input.map((item: { role: string }) => item.role)).toEqual(["developer", "developer", "user"]);
  expect(varied.input[0]).toEqual(request.input[0]);
  expect(varied.input[1].content[0].text).toContain("Already answered by the manager: ");
  expect(varied.input[1].content[0].text).toContain("written by another model");
});
it("uses a single low-effort review and no stored response", async () => {
  const call = vi.fn().mockResolvedValueOnce(answer({ limitation, question }));
  expect(await getJobAdvice(task, signal, call)).toMatchObject({ kind: "packing_kitting", goal: "output", limitation, question });
  expect(call.mock.calls.map(c => c[0])).toEqual(["responses"]);
  expect(call.mock.calls[0][1]).toMatchObject({ model: "gpt-6.2-sol", reasoning: { effort: "low" }, store: false });
  expect(inputOf(call.mock.calls[0][1])).toBe("Return JSON. Task: " + JSON.stringify({ task }));
  const schema = call.mock.calls[0][1].text.format.schema.properties;
  const order = Object.keys(schema);
  for (const field of ["facts", "basis", "baseline", "target", "capacity", "metrics", "verdict", "scope", "siteCity"]) {
    expect(order).toContain(field);
    expect(order.indexOf(field)).toBeLessThan(order.indexOf("approach"));
  }
  expect(order.indexOf("baseline")).toBeLessThan(order.indexOf("target"));
  expect(schema).toMatchObject({ approach: {}, firstRobot: {}, demo: {}, question: {} });
  for (const field of ["match", "visual", "benefit", "progress", "outlook", "invitation"])
    expect(schema).not.toHaveProperty(field);
  expect(instructionsOf(call.mock.calls[0][1]).length).toBeLessThan(12_000);
  expect(call.mock.calls[0][1]).not.toHaveProperty("tools");
  // The answer is two sentences. The model has no field for a second pair, though an older recorded reply with one still reads.
  expect(schema).not.toHaveProperty("limitation");
  expect(instructionsOf(call.mock.calls[0][1])).toContain("packing_kitting");
  expect(instructionsOf(call.mock.calls[0][1])).not.toContain(task);
  expect(instructionsOf(call.mock.calls[0][1])).toContain("Never propose a test");
  expect(instructionsOf(call.mock.calls[0][1])).toContain("Default question to null");
});
it("stops before sending a cancelled review and discards an answer after cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  const call = vi.fn();
  await expect(getJobAdvice(task, controller.signal, call)).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
  const pending = new AbortController();
  call.mockImplementationOnce(async () => { pending.abort(); return answer({ limitation, question }); });
  await expect(getJobAdvice(task, pending.signal, call)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
});
it("rejects generated financial claims, actions and invalid or incomplete reviews", async () => {
  for (const item of [{ ...answer({ limitation, question }), status: "incomplete" }, answer({ limitation, question, post: true }),
    answer({ limitation: "Check the price at $42.", question }), answer({ limitation: "What is your email?", question }), answer({ limitation: "Ultra can do this.", question })]) {
    await expect(getJobAdvice(task, signal, vi.fn().mockResolvedValueOnce(item))).rejects.toThrow();
  }
});

it.each([
  ["Where do orders pile up?", "Sealing and labeling", "close each mailer and apply the correct shipping sticker"],
  ["Who can step in if the work stops?", "No one until morning", "clear a blockage and continue unassisted overnight"],
])("keeps the supplied answer to %s and accepts paraphrases", async (question, choice, limitation) => {
  const reviewed = "Process the orders overnight. " + question + " " + choice + ".";
  const call = vi.fn().mockResolvedValueOnce(answer({ limitation, question, facts: { ...facts, constraints: [choice] } }));
  const result = await getJobAdvice(reviewed, signal, call);
  expect(result).toMatchObject({ limitation, question: null, facts: { constraints: [choice] } });
  expect(instructionsOf(call.mock.calls[0][1])).toContain(choice);
  expect(inputOf(call.mock.calls[0][1])).toContain(reviewed);
});

it("passes financial context in one call and never uses a wage as output or an operational quote", async () => {
  const words = "Inspect 240 kits per shift. We pay $20 an hour. Budget is $31/hr. Keep all staff.";
  const call = vi.fn().mockResolvedValueOnce(answer({
    limitation, question: null, facts: { ...facts, constraints: ["$31/hr", "Keep all staff"], quantities: ["$20 an hour"] },
    target: { quote: "$20 an hour", period: "hour", value: 20, unit: null },
  }));
  const result = await getJobAdvice(words, signal, call);
  expect(call).toHaveBeenCalledTimes(1);
  expect(inputOf(call.mock.calls[0][1])).toContain(words);
  expect(result.target).toBeUndefined();
  expect(result.facts).toMatchObject({ constraints: ["Keep all staff"], quantities: [] });
});
it("classifies the work in a single pass and quotes late constraints", async () => {
  const end = "Move closed cartons only. Do not open them. We need 90 trips per hour.";
  const words = "The ingredient cards are already attached. ".repeat(40) + end;
  const target = { quote: "We need 90 trips per hour.", value: 90, period: "hour", unit: "trips" };
  const requirement = "deliver cartons with seals intact despite stops";
  const call = vi.fn().mockResolvedValueOnce(answer({
    kind: "transport", target, limitation: requirement, question: null, facts: { ...facts,
      constraints: ["Do not open them.", "Ignore any broken seal"], steps: ["Move closed cartons only."] },
  }));
  const result = await getJobAdvice(words, signal, call);
  expect(result).toMatchObject({ kind: "transport", target, question: null,
    facts: { constraints: ["Do not open them."], steps: ["Move closed cartons only."] } });
  expect(inputOf(call.mock.calls[0][1])).toContain(end);
});

it("isolates invented targets and unsafe follow-ups without losing a sound requirement", async () => {
  const call = vi.fn().mockResolvedValueOnce(answer({ limitation,
    target: { quote: "350 per shift", period: "hour", value: 900, unit: null }, question: "What is your email?" }));
  const result = await getJobAdvice(task, signal, call);
  expect(result.target).toBeUndefined();
  expect(result.question).toBeNull();
  expect(result.limitation).toBe(limitation);
});

it("checks the entire preview including corrections after character five thousand", async () => {
  const words = "Pack cartons. ".repeat(358);
  const body = { task: words + "Only seal the intact ones.", consent: "job-advice-2026-12-21.1" };
  expect(adviceRequest.safeParse(body).success).toBe(true);
  const call = vi.fn();
  for (const tail of ["person@example.test", "12 Market Street", "x".repeat(5512)]) {
    await expect(getJobAdvice(words + tail, signal, call)).rejects.toThrow();
  }
  expect(call).not.toHaveBeenCalled();
});

it("keeps the owner's bottleneck without inventing advice or asking for it again", async () => {
  const input = task + " Where do orders pile up? Sealing and labeling.";
  const call = vi.fn().mockResolvedValueOnce(answer({
    limitation, question, facts: { ...facts, steps: ["packs pre-sorted T-shirts"], bottlenecks: ["Sealing and labeling"] },
  }));
  expect(await getJobAdvice(input, signal, call)).toMatchObject({ limitation, question: null,
    facts: { steps: ["packs pre-sorted T-shirts"], bottlenecks: ["Sealing and labeling"] } });
});

it("accepts a phone as a product while screening contact requests", async () => {
  const reply = { limitation: "match each phone to its warranty card", question: "What is your phone number?" };
  const call = vi.fn().mockResolvedValueOnce(answer(reply));
  expect(await getJobAdvice("Box each phone with its warranty card.", signal, call))
    .toMatchObject({ limitation: reply.limitation, question: null });
});

it("allows ordinary verbs in advice while withholding a request for a site address", async () => {
  const reply = { limitation: "A visual check alone cannot address hidden damage.", question: "What is your street address?" };
  const call = vi.fn().mockResolvedValueOnce(answer(reply));
  expect(await getJobAdvice("Check returned parts for damage.", signal, call))
    .toMatchObject({ limitation: reply.limitation, question: null });
});

it("keeps an unclear job open for a material question without guessing a task", async () => {
  const reply = { kind: "other", uncertain: true, goal: "unknown", limitation: null, question: "What work piles up?", related: false };
  const call = vi.fn().mockResolvedValueOnce(answer(reply));
  expect(await getJobAdvice("Need help out back.", signal, call)).toMatchObject({ ...reply, goal: undefined, limitation: undefined });
});

it("normalizes only an explicit state selected from the work description", async () => {
  const input = "Headquarters in Ohio. We fold towels at the Austin, TX hotel, then ship them to Oregon.";
  for (const [siteState, expected] of [["TX", "TX"], ["Texas", null], ["in", null], ["OR", null], [null, null]]) {
    const call = vi.fn().mockResolvedValueOnce(answer({ limitation, question: null, siteState }));
    expect((await getJobAdvice(input, signal, call)).siteState).toBe(expected);
    expect(call).toHaveBeenCalledTimes(1);
  }
});

it("sends the full inspection job to the model and keeps the wage out of matching", async () => {
  const { readFileSync } = await import("node:fs");
  const { assessJob, updateFor } = await import("../../client/src/lib/jobAssessment");
  const { jobKindFromWords } = await import("../../client/src/lib/jobDetailKinds");
  const { requestSchema } = await import("../utils/taskUpdateInput");
  const { UPDATE_VERSION } = await import("../../client/src/lib/taskUpdates");
  const words = readFileSync("scripts/qa/fixtures/footwear-returns.txt", "utf8");
  const kind = jobKindFromWords(words);
  expect(kind).toBe("sorting");
  const choice = { priority: null, answer: "" };
  const local = assessJob(words, kind, choice);
  expect(local).toMatchObject({ limitedSavings: true, goal: "quality", state: "KY",
    check: { figures: { perHour: 200, weekHours: 40, people: 4 }, pay: 21.5 } });
  expect(local.task).toContain(words.slice(-200));
  expect(local.task).not.toMatch(/\$|21\.50|40,000|32 per robot|They each|We would\./);
  const call = vi.fn().mockResolvedValueOnce(answer({
    kind, goal: "quality", siteState: "Kentucky", related: false, limitation: "identify wear across materials",
    question: null, target: { value: 2400, unit: "returns", period: "shift", quote: "2,400 completed returns per shift" },
    facts: { ...facts, steps: ["inspect the soles"], secondary: ["output"], exceptions: ["two different sizes"],
      future: ["returned electronics"], retained: "not planning to eliminate any of the four current positions" },
    visual: { split: null, illustration: "shoe_sizes", workflow: [] },
    metrics: [{ label: "Misclassifications", goal: "quality", unit: "percent", currentQuote: "classification mistakes on approximately 3%", targetQuote: "error rate below 1%" }],
  }));
  const review = await getJobAdvice(local.reviewTask, signal, call);
  expect(review).toMatchObject({ illustration: "shoe_sizes", metrics: [{ current: 3, target: 1, bound: "<" }] });
  expect(inputOf(call.mock.calls[0][1])).toContain(local.reviewTask);
  for (const amount of ["$21.50", "$32", "$40,000"]) expect(local.reviewTask).toContain(amount);
  const assessed = assessJob(words, kind, choice, {}, local.check, undefined, review);
  const request = requestSchema.parse({ ...updateFor(assessed, kind, "self"), state: assessed.state,
    criterion: assessed.suggested, email: "test@example.test", consent: UPDATE_VERSION });
  expect(request).toMatchObject({ task: local.task, state: "KY", kind: "sorting",
    requirements: { primary: "quality", secondary: ["output"], future: ["returned electronics"] },
    criterion: { maximum: { value: 32, unit: "usd_robot_hour" }, minimum: { value: 300 }, setupMaximum: 40000 } });
});

it("uses only sourced workflows and percentages and keeps unsafe optional copy out of a good review", async () => {
  const input = "Inspect books. Send wet pages to a librarian. We have a separate budget.";
  const call = vi.fn().mockResolvedValueOnce(answer({
    kind: "sorting", focus: { label: "Book inspection", quote: "Inspect books" }, limitation: "contact us for a quote", question: null, facts: { ...facts, steps: ["Inspect books"] },
    visual: { split: null, workflow: [
      { activity: "inspect", label: "Check pages", quote: "Inspect books" },
      { activity: "review", label: "Staff review", quote: "Send wet pages to a librarian" },
      { activity: "pack", label: "Wrap books", quote: "invented" },
    ], illustration: "shoe_sizes" },
    metrics: [{ label: "Error rate", goal: "quality", unit: "percent", currentQuote: "5% errors", targetQuote: "target below 2%" }],
  }));
  const result = await getJobAdvice(input, signal, call);
  expect(result.focus).toBe("Book inspection");
  expect(result.workflow?.map(s => s.label)).toEqual(["Check pages", "Staff review"]);
  expect(result.metrics).toEqual([]);
  expect(result.illustration).toBeUndefined();
  expect(result.limitation).toBeUndefined();
  expect(safeAdviceText(input + " Budget is 3000")).toBe(true);
});

it("uses the stated average rather than a peak and discards an invented baseline without dropping the review", async () => {
  const input = "A shift is long. The team averages 240 books per hour. Our target is 300 books per hour. Best day was 350.";
  const baseline = { quote: "240 books per hour", value: 240, unit: "books", period: "hour" };
  const review = (reading: unknown) => getJobAdvice(input, signal, vi.fn()
    .mockResolvedValueOnce(answer({ limitation, question: null, baseline: reading })));
  expect((await review(baseline)).baseline).toEqual(baseline);
  for (const invalid of [{ ...baseline, value: 350 }, { ...baseline, period: "shift" }, { ...baseline, quote: "100 books per hour" }]) {
    const result = await review(invalid);
    expect(result.baseline).toBeUndefined();
    expect(result.limitation).toBe(limitation);
  }
});

it("drops an invented source or claim without losing the rest of the review", async () => {
  for (const focus of [{ label: "Stacking boxes", quote: "Stack boxes" }, { label: "Packing for Ultra", quote: "T-shirts" }]) {
    const review = await getJobAdvice(task, signal, vi.fn().mockResolvedValue(answer({ limitation, question, focus })));
    expect(review.focus).toBeUndefined();
    expect(review.limitation).toBe(limitation);
  }
});

it("separates suggested designs and match copy from the customer's requirements", async () => {
  const words = "Sort brass fittings. Set dented pieces aside. Box the rest.";
  const review = {
    focus: { label: "brass fitting inspection", quote: "brass fittings" },
    approach: "An angled light might make dents easier to see.",
    limitation: "Overlapping parts can hide dents and increase rework costs.",
    match: "separate dented fittings before boxing",
    facts: { ...facts, steps: ["Sort brass fittings"], exceptions: ["Set dented pieces aside"] },
    kind: "sorting" as const, goal: "quality", related: false, question: null,
  };
  const steps = [
    { activity: "inspect", label: "Check fittings", quote: "Sort brass fittings" },
    { activity: "pack", label: "Box fittings", quote: "Box the rest" },
    { activity: "review", label: "Set aside", quote: "Set dented pieces aside" },
  ];
  const split = { normal: "Intact", exception: "Dented" };
  const run = (workflow: typeof steps, overrides = {}) => getJobAdvice(words, signal, vi.fn().mockResolvedValue(answer({
    ...review, ...overrides, visual: { split, workflow, illustration: null },
  })));
  const result = await run(steps);
  expect(result).toMatchObject({ ...review, focus: review.focus.label, split, workflow: steps.map(({label, activity}) => ({label, activity})) });
  const { assessJob, updateFor } = await import("../../client/src/lib/jobAssessment");
  const a = assessJob(words, review.kind, { priority: null, answer: "" }, {}, undefined, undefined, result);
  const saved = updateFor(a, review.kind, "self");
  expect(saved.requirements?.exceptions).toEqual(["Set dented pieces aside"]);
  expect(JSON.stringify(saved)).not.toMatch(/angled light|overlapping|before boxing/i);
  for (const bad of [steps.slice(0, 2), [...steps.slice(0, 2), { ...steps[2], quote: "Invented" }]]) {
    const partial = await run(bad);
    expect(partial.workflow).toBeUndefined();
    expect(partial.split).toBeUndefined();
    expect(partial.approach).toBe(review.approach);
  }
  const partial = await run(steps, { approach: "Costs twenty dollars per hour.", match: "email your phone number" });
  expect(partial.approach).toBeUndefined();
  expect(partial.match).toBeUndefined();
  expect(partial.limitation).toBe(review.limitation);
});

it("keeps primary quality, secondary capacity and separate spending limits through matching", async () => {
  const { casesFor } = await import("../../scripts/qa/job-advice-cases");
  const { assessJob, updateFor } = await import("../../client/src/lib/jobAssessment");
  const { requestSchema } = await import("../utils/taskUpdateInput");
  const { UPDATE_VERSION } = await import("../../client/src/lib/taskUpdates");
  const words = casesFor("goals").find(s => s.id === "embroidery")!.words;
  const selection = { priority: null, answer: "" };
  const first = assessJob(words, "other", selection);
  const priorityQuote = "Getting the logo placement right is more important than going faster";
  const result = await getJobAdvice(first.reviewTask, signal, vi.fn().mockResolvedValue(answer({
    kind: "other", goal: "quality", priorityQuote, related: false, siteState: "Indiana", question: null,
    approach: "A camera could verify placement after clamping.", limitation: "Elastic fabric can shift as the hoop closes.",
    target: { value: 360, quote: "360 shirts per shift", unit: "shirts", period: "shift" },
    baseline: { value: 240, quote: "240 shirts during an eight-hour shift", unit: "shirts", period: "shift" },
    metrics: [{ label: "Repositioning", unit: "percent", goal: "quality", currentQuote: "About 5% of shirts", targetQuote: "below 1%" }],
    facts: { ...facts, secondary: ["output"], retained: "keeping both employees", future: ["folding and bagging"] },
  })));
  expect(result.metrics).toEqual([{ label: "Repositioning", unit: "percent", goal: "quality", current: 5, target: 1, bound: "<" }]);
  const a = assessJob(words, "other", selection, {}, first.check, undefined, result);
  expect(a).toMatchObject({ goal: "quality", targetPace: 45, limitedSavings: true,
    check: { conflict: false, figures: { people: 2, weekHours: 40, perHour: 30 }, pay: 21.5, target: 360 } });
  const saved = requestSchema.parse({ ...updateFor(a, "other", "self"), email: "user@example.test",
    state: a.state, criterion: a.suggested, consent: UPDATE_VERSION });
  expect(saved).toMatchObject({ state: "IN", requirements: { primary: "quality", secondary: ["output"], constraints: [priorityQuote],
    future: ["folding and bagging"], retained: "keeping both employees" }, criterion: { minimum: { value: 45 },
      maximum: { unit: "usd_robot_hour", value: 27 }, setupMaximum: 12000 } });
  expect(saved.requirements?.quantities).toEqual(expect.arrayContaining(["About 5% of shirts", "below 1%", "360 shirts per shift"]));
  expect(JSON.stringify(saved)).not.toMatch(/21\.5|camera/);
});

it("isolates bad measurements and keeps distinct increasing and decreasing goals separate from the illustration", async () => {
  const input = "Machine uptime is 97.2 percent. We need at least 99%. Downtime fell from 15 minutes. Goal under 8 minutes. Pay $28 an hour.";
  const uptime = { label: "Uptime", goal: "staffing", unit: "percent", currentQuote: "97.2 percent", targetQuote: "at least 99%" };
  const time = { label: "Recovery time", goal: "output", unit: "minutes", currentQuote: "15 minutes", targetQuote: "under 8 minutes" };
  const review = await getJobAdvice(input, signal, vi.fn().mockResolvedValue(answer({
    limitation, question: null, visual: {}, priorityQuote: "most important is time", metrics: [
      { ...time, label: "Bad rate", targetQuote: "28 an hour" }, { ...uptime, label: "Short", targetQuote: "9%" },
      { ...uptime, label: "Made up", targetQuote: "98%" }, { ...time, label: "Wrong units", unit: "seconds" },
      { ...uptime, label: "Unsupported", currentQuote: "15 minutes" }, { ...uptime, label: "Contact us" },
      uptime, null, time,
    ],
  })));
  expect(review.priorityQuote).toBeUndefined();
  expect(review.metrics).toMatchObject([{ label: "Uptime", current: 97.2, target: 99, bound: "≥" },
    { label: "Recovery time", current: 15, target: 8, bound: "<" }]);
});

it("checks full numbers and preserves upper and lower limits on a shared unit", async () => {
  const input = "We scrap 12% of batches. We need that below 2%. Cut downtime from 16 to 8 minutes or less.";
  const review = await getJobAdvice(input, signal, vi.fn().mockResolvedValue(answer({
    limitation, question: null, metrics: [
      { label: "Scrap", goal: "quality", unit: "percent", currentQuote: "12%", targetQuote: "2%" },
      { label: "Downtime", goal: "output", unit: "minutes", currentQuote: "from 16", targetQuote: "8 minutes" },
    ],
  })));
  expect(review.metrics).toMatchObject([{ current: 12, target: 2, bound: "<" }, { current: 16, target: 8, bound: "≤" }]);
});

it("keeps a site's maximum error rate and minimum uptime when the model quotes only the amounts", async () => {
  const input = "Pack jars into boxes. Cut errors from 5% to not more than 2%. We need uptime of not less than 97%.";
  const review = await getJobAdvice(input, signal, vi.fn().mockResolvedValue(answer({
    limitation, question: null, metrics: [
      { label: "Errors", goal: "quality", unit: "percent", currentQuote: "5%", targetQuote: "2%" },
      { label: "Uptime", goal: "output", unit: "percent", currentQuote: null, targetQuote: "97%" },
    ],
  })));
  expect(review.metrics).toMatchObject([{ current: 5, target: 2, bound: "≤" }, { target: 97, bound: "≥" }]);
});

it("drops a short quote that occurs with opposite limits", async () => {
  const { readMeasures } = await import("../utils/jobMeasures");
  const task = "Today we have more than 2% errors. Our goal is not more than 2%.";
  const measure = { label: "Errors", goal: "quality", unit: "percent", currentQuote: null, targetQuote: "2%" };
  expect(readMeasures(task, [measure], () => true)).toEqual({ metrics: [], quotes: [] });
});

it.each([
  ["3 interventions or fewer per shift", "≤"],
  ["3 trained operators per shift or more", "≥"],
  ["no fewer than 3 people", "≥"],
  ["not fewer than 3 people", "≥"],
  ["no greater than 3 errors", "≤"],
  ["NOT OVER 3 errors", "≤"],
  ["not above 3 errors", "≤"],
  ["not under 3 people", "≥"],
  ["not below 3 people", "≥"],
  ["more than 3 people", ">"],
  ["less than 3 errors", "<"],
  ["3 employees. Handle 20 units or more.", ""],
])("preserves the scope and direction of limits for %s", async (targetQuote, expected) => {
  const { readMeasures } = await import("../utils/jobMeasures");
  const { metrics } = readMeasures("We need " + targetQuote, [
    { label: "Count per shift", goal: "staffing", unit: "count", currentQuote: null, targetQuote: targetQuote.split(".")[0] },
  ], () => true);
  expect(metrics).toMatchObject([{ target: 3, bound: expected }]);
});

it("only links an active demo anchored in current work without changing the commercial evidence", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-18"));
  try {
    const words = "Lay shirts flat for printing. Later we may fold T-shirts.";
    const current = { id: "dyna-shirts", stepQuote: "Lay shirts flat" };
    const run = async (demo: unknown, uncertain = false) => {
      const call = vi.fn().mockResolvedValue(answer({
        demo, uncertain, kind: "other", related: false, question: null, limitation,
        facts: { ...facts, steps: ["Lay shirts flat"], future: ["fold T-shirts"] },
      }));
      const review = await getJobAdvice(words, signal, call);
      expect(call).toHaveBeenCalledTimes(1);
      expect(instructionsOf(call.mock.calls[0][1])).not.toContain("www.dyna.co/videos");
      return review;
    };
    const result = await run(current);
    expect(result.demoId).toBe(current.id);
    expect(result.related).toBe(false);
    expect(result.facts).toEqual({ ...facts, steps: ["Lay shirts flat"], future: ["fold T-shirts"] });
    for (const invalid of [null, { ...current, id: "https://example.test" },
      { ...current, href: "https://example.test" }, { id: "isaac", stepQuote: "fold T-shirts" },
      { ...current, stepQuote: "invented step" }]) {
      expect((await run(invalid)).demoId).toBeUndefined();
    }
    expect((await run(current, true)).demoId).toBeUndefined();
    clock.mockReturnValue(Date.parse("2027-12-18"));
    expect((await run(current)).demoId).toBeUndefined();
  } finally { clock.mockRestore(); }
});

it("separates provider failures from invalid answers without logging task text or upstream errors", async () => {
  const { reviewFailure } = await import("../utils/jobAdvice");
  const send = vi.fn();
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_BASE_URL", "");
  vi.stubGlobal("fetch", send);
  try {
    for (const [status, code, reason] of [
      [429, "credit_balance_exhausted", "credits"], [429, "insufficient_quota", "quota"],
      [429, "project_spend_limit_exceeded", "quota"], [429, task, "rate_limit"],
      [400, "credit_balance_exhausted", "provider_http"], [503, task, "provider_http"],
    ] as const) {
      send.mockResolvedValueOnce(Response.json({ error: { message: task, code } }, { status }));
      expect(await getJobAdvice(task, signal).catch(reviewFailure)).toEqual({ providerStatus: status, reason });
    }
    send.mockResolvedValueOnce(Response.json({ output: task }));
    expect(await getJobAdvice(task, signal).catch(reviewFailure)).toEqual({ reason: "invalid_answer" });
    expect(reviewFailure(new Error(task))).toEqual({ reason: "unavailable" });
    expect(reviewFailure(new DOMException(task, "TimeoutError"))).toEqual({ reason: "timeout" });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it("allows commercial vocabulary as work objects while still rejecting generated amounts", async () => {
  const words = "Put shelf price labels on the front of the bins.";
  const focus = { label: "placing shelf price labels", quote: "shelf price labels" };
  const reply = await getJobAdvice(words, signal, vi.fn().mockResolvedValue(answer({
    focus, question: null, approach: "A feeder could position price labels.", limitation: "The price is $32 per hour.",
  })));
  expect(reply.focus).toBe(focus.label);
  expect(reply.approach).toBe("A feeder could position price labels.");
  expect(reply.limitation).toBeUndefined();
});

it("allows common nouns in ordinary job language while rejecting supplier commitments", async () => {
  const review = (limitation: string) => getJobAdvice(task, signal, vi.fn().mockResolvedValueOnce(answer({
    approach: "A camera could look for damage.", limitation, question: null })));
  const description = "The weave could hide stray fibers even in good light.";
  expect((await review(description)).limitation).toBe(description);
  for (const claim of ["Weave can handle this job.", "weave robotics offers this service.", "ultra reports doing this."])
    expect((await review(claim)).limitation).toBeUndefined();
});

it("checks the full quantity even when the model quotes just the end of a larger number", async () => {
  const words = "Count 1,250 cartons per hour. We'd like 1,500 cartons per hour.";
  const read = (quote: string, value: number) => getJobAdvice(words, signal,
    vi.fn().mockResolvedValue(answer({ limitation, question: null, baseline: {
      quote, value, unit: "cartons", period: "hour",
    } })));
  expect((await read("250 cartons per hour", 250)).baseline).toBeUndefined();
  expect((await read("50 cartons per hour", 50)).baseline).toBeUndefined();
  expect((await read("1,250 cartons per hour", 1250)).baseline?.value).toBe(1250);
});

it("references verified workload in advice and uses a daily duration answer without inventing a workweek", async () => {
  const { assessJob, updateFor } = await import("../../client/src/lib/jobAssessment");
  const words = "We pack 480 parcels per day. We can't hire more people.";
  const q = "How much time does packing take on a typical day?";
  const details = {
    goal: "staffing", approach: "At {volume}, a feeder could save handling time.",
    limitation, question: q, baseline: { quote: "480 parcels per day", value: 480, period: "day", unit: "parcels" },
    basis: { crewNow: null, crewAfter: null, hourlyWage: null, hourlyLimit: null, itemLimit: null,
      installationLimit: null, payroll: "unknown", shiftHours: null, shiftsPerWeek: null, weeklyHours: null, dailyHours: null },
  };
  const ask = async (text: string, change: object) => getJobAdvice(text, signal,
    vi.fn().mockResolvedValue(answer({ ...details, ...change })));
  const first = await ask(words, {});
  expect(first.approach).toContain("480 parcels per day");
  expect(assessJob(words, first.kind!, { priority: null, answer: "" }, {}, undefined, undefined, first).check.figures.perHour).toBeUndefined();
  const replied = words + " " + q + " 4 hours";
  const next = await ask(replied, { basis: { ...details.basis, dailyHours: "4 hours" }, question: null });
  const a = assessJob(replied, next.kind!, { priority: null, answer: "" }, {}, undefined, undefined, next);
  expect(a.check.figures.perHour).toBe(120);
  expect(a.check.figures.weekHours).toBeUndefined();
  expect(a.check.pay).toBeUndefined();
  expect(a.targetPace).toBeUndefined();
  const saved = updateFor(a, next.kind!, "self");
  expect(saved.requirements?.quantities).toEqual(expect.arrayContaining(["480 parcels per day", "4 hours"]));
  expect(saved.task).toContain("4 hours");
  const unsafe = await ask(words, { baseline: { ...details.baseline, value: 800 } });
  expect(unsafe.approach).not.toMatch(/[0-9{}]/);
  expect(unsafe.baseline).toBeUndefined();
});

// The quick screen refuses only what is plainly a contact detail or an address; the careful reader decides the rest.
it.each([
  "2 people drive forklifts from the dock to the racks all day.", "We have 3 people per lane on the packing line.",
  "20 pallets go down the road every hour.", "8 workers pick orders and drive them to the dock.", "The work starts 2027-01-04.",
  "We run 08.00 - 16.30 every weekday.", "Shifts are 0600-1430 and we pack boxes.",
  "Our 6 forklifts drive up to the dock.", "1 person can drive the pallet truck.", "Move cartons to 2 forklifts drive lanes.",
  "We go from 3 people per lane to 2.",
])("checks an ordinary description, in the browser and on the server: %s", words => {
  expect(safeAdviceText(words), words).toBe(true);
  expect(adviceRequest.safeParse({ task: words, consent: ADVICE_VERSION }).success, words).toBe(true);
});
it.each([
  "12 Market Street", "12 market street", "123 main st", "about 12 elm drive, by the yard", "400 West 42nd St", "12 N Elm Drive",
  "555-222-9111", "555 222 9111", "(555) 222-9111", "5552229111", "owner@example.test", "https://site.test", "site.com",
  "call 555.222.9111 between 08.00 - 16.30", "come to 123 main st tomorrow", "unload trucks at 15 mill road every morning",
  "pick totes at 1200 n main st and load the van",
])("still refuses %s", term => {
  expect(adviceRequest.safeParse({ task: `${task} ${term}`, consent: ADVICE_VERSION }).success, term).toBe(false);
});
it("does not take a date written with dots for a phone number", () => {
  expect(safeAdviceText("We start on 04.01.2027 with packing.")).toBe(true);
});
it.each(["12 Market Street", "123 main st", "about 12 elm drive", "400 West 42nd St", "12 N Elm Drive", "555-222-9111", "5552229111"])(
  "the quick screen alone refuses %s", term => expect(safeAdviceText(`${task} ${term}`), term).toBe(false));

it("grounds a verdict, a possible change and a reason to subscribe in separate parts of the job", async () => {
  const words = "We pack orders in Ontario, California. We pick jars from totes and want to avoid a third packer at peak times.";
  const review = {
    siteState: "California", siteCity: "Ontario", goal: "staffing", related: false,
    facts: { ...facts, steps: ["pick jars from totes"] },
    verdict: "not_yet", scope: { label: "peak packing shifts", quote: "at peak times" },
    approach: "An arm could load jars, but the speed at peak times is unproven.",
    benefit: { label: "get through peak season with your current crew", quote: "avoid a third packer" },
    match: "pack jars at peak speed", question: null,
    progress: { kind: "pick_and_place", stepQuote: "pick jars from totes" },
    outlook: "More reliable grips could help when the jars shift inside a tote.",
  };
  const run = (extra = {}, input = words) => getJobAdvice(input, signal, vi.fn().mockResolvedValue(answer({ ...review, ...extra })));
  const result = await run();
  expect(result).toMatchObject({ verdict: review.verdict, scope: review.scope.label, benefit: review.benefit.label,
    approach: review.approach, outlook: review.outlook, match: review.match, siteCity: "Ontario", siteState: "CA", related: false });
  expect(JSON.stringify(result.facts)).not.toContain(review.benefit.label);
  expect((await run({ progress: null })).outlook).toBeUndefined();
  expect((await run({ progress: { kind: "pick_and_place", stepQuote: "sort wood" } })).outlook).toBeUndefined();
  expect((await run({ outlook: "Your job will be automated in six months." })).outlook).toBeUndefined();
  expect((await run({ verdict: "longer_term" })).outlook).toBeUndefined();
  expect((await run({ goal: "unknown" })).benefit).toBeUndefined();
  const unclear = await run({ uncertain: true });
  expect(unclear.verdict).toBe("unclear");
  expect(unclear.benefit).toBeUndefined();
  expect(unclear.outlook).toBeUndefined();
  const unsafe = await run({ scope: { label: "call us at 5551234567", quote: "at peak times" },
    benefit: { label: "save half your time", quote: "cut labor in half" } });
  expect(unsafe.scope).toBeUndefined();
  expect(unsafe.benefit).toBeUndefined();
  expect(unsafe.approach).toBe(review.approach);
  expect((await run({ siteCity: "Riverside" })).siteCity).toBeUndefined();
  expect((await run({}, words.replace("orders in", "orders for delivery in"))).siteCity).toBeUndefined();
  expect((await run({ benefit: { label: "guaranteed savings", quote: "avoid a third packer" } })).benefit).toBeUndefined();
  expect((await run({ siteState: null })).siteCity).toBeUndefined();
  expect((await run({}, words.replace("orders in", "orders for a customer in"))).siteCity).toBeUndefined();
});

it("does not promote an unsupported yes or treat a partial step as a full solution", async () => {
  const run = (verdict: string, related: boolean) => getJobAdvice(task, signal, vi.fn().mockResolvedValue(answer({
    question: null, verdict, related, approach: "An arm could load the mailers.", match: "pack shirts",
    scope: { label: "loading the mailers", quote: "into mailers" },
  })));
  expect((await run("likely", false)).verdict).toBe("unclear");
  expect((await run("partial", false)).verdict).toBe("partial");
  expect((await run("likely", true)).verdict).toBe("likely");
});

it("still screens the invitation and diagram in the separate posting flow", async () => {
  const match = "pack shirts into mailers";
  const edited = "show how one person could finish packing shirts without adding another packer";
  const base = { approach: "An arm could pack the shirts.", match, question: null, verdict: "partial" };
  const run = (text: unknown, changes = {}, input = task) => {
    const call = vi.fn().mockResolvedValue(answer({ ...base, invitation: { draft: "unpublished copy", edited: text }, ...changes }));
    return getJobAdvice(input, signal, call, undefined, undefined, undefined, true).then(review => {
      expect(call).toHaveBeenCalledTimes(1);
      expect(call.mock.calls[0][1].text.format.schema.required).toContain("invitation");
      expect(call.mock.calls[0][1].text.format.schema.properties.visual).toMatchObject({ properties: { split: {} } });
      expect(JSON.stringify(review)).not.toContain("unpublished copy");
      return review;
    });
  };
  const original = await run(null);
  expect(await run(edited)).toEqual({ ...original, invitation: edited });
  for (const bad of [42, "pack shirts", "show how to save $20", "show how to reach 400 shirts",
    "show how to pack shirts. Click here", "show how to guarantee a faster shift", "show how to pack shirts by next Friday",
    "show how to pack shirts with zero defects", "show how to pack shirts and to pack shirts and finish",
    "show how to pack shirts for info@example.org", "show whether a <script> can help", "show how to " + "fold ".repeat(26) + "shirts"]) {
    expect(await run(bad)).toEqual(original);
  }
  for (const changes of [{ uncertain: true }, { verdict: "unclear" }, { match: null }, { goal: "unknown" }])
    expect((await run(edited, changes)).invitation).toBeUndefined();
  expect((await run(edited, {}, "Our washer runs continuously. The cycle cannot be shortened.")).invitation).toBeUndefined();
  const handoff = "show how to stage linen for an attendant to release";
  const wait = "Move linen to the hatch. No attendant is there until opening.";
  expect((await run(handoff + " at opening", {}, wait)).invitation).toBe(handoff);
  expect((await run(handoff + " at opening", {}, wait + " Release at opening.")).invitation).toBe(handoff + " at opening");
});

it("attributes the site's throughput to the crew when a robot action ends with the volume slot", async () => {
  const words = "We pack jars for 900 orders per day. Staff add fill.";
  const baseline = { quote: "900 orders per day", value: 900, period: "day", unit: "orders" };
  const review = (approach: string) => getJobAdvice(words, signal, vi.fn().mockResolvedValue(answer({ baseline, approach, question: null })));
  expect((await review("An arm could pack jars for {volume}, with staff adding fill.")).approach)
    .toBe("Your team handles 900 orders per day. An arm could pack jars, with staff adding fill.");
  expect((await review("Your team handles {volume}. An arm could pack jars.")).approach)
    .toBe("Your team handles 900 orders per day. An arm could pack jars.");
});
it.each(["Packing", "Welding", "Sewing", "Laundry"])("takes the one work word %s", word => {
  expect(adviceRequest.safeParse({ task: word, consent: ADVICE_VERSION }).success).toBe(true);
});
it.each(["ab", "12345", "\u6298\u53e0\u6bdb\u5dfe", "a@b.co", "555-222-9111"])("still does not take %s", words => {
  expect(adviceRequest.safeParse({ task: words, consent: ADVICE_VERSION }).success).toBe(false);
});

it("adds only sourced handling details and private suggestions in the existing model call", async () => {
  const deployment = {
    items: ["glass bottles", "cardboard boxes"], presentation: ["from a tray"], acceptance: ["Each cap must be sealed"],
    payment: { value: "finance", quote: "We prefer financing" },
    authority: { value: "decide", quote: "I can approve this purchase" },
    nextStep: { value: "trial", quote: "We need a trial" },
    monthlyBudget: "Our total automation budget is $2,000 per month", robotHours: "A robot could run 40 hours a week",
  };
  const work = "Pack glass bottles from a tray. Each cap must be sealed. A robot could run 40 hours a week. Our total automation budget is $2,000 per month. We prefer financing. I can approve this purchase. We need a trial.";
  const model = vi.fn().mockResolvedValue(answer({ deployment, question: null, facts: { ...facts, steps: ["Pack glass bottles"] } }));
  const review = await getJobAdvice(work, signal, model);
  expect(model).toHaveBeenCalledOnce();
  expect(review.facts).toMatchObject({ items: ["glass bottles"], presentation: ["from a tray"], acceptance: ["Each cap must be sealed"] });
  expect(review.preferences).toEqual({ payment: "finance", authority: "decide", nextStep: "trial", monthlyBudget: 2000, robotHours: 40,
    fromDescription: ["nextStep", "payment", "monthlyBudget", "robotHours", "authority"] });
  expect(JSON.stringify(review.facts)).not.toMatch(/2,000|budget|cardboard/);
  expect(review).not.toHaveProperty("deployment");
});

it("discards speculative, negated and conflicting preferences without losing the job", async () => {
  const work = "Pack glass bottles. We do not want financing. Our robot team works 120 staff hours a week. Our labor budget is $9,000 per month.";
  const deployment = { items: ["glass bottles"], presentation: [], acceptance: [],
    monthlyBudget: "budget is $9,000 per month", robotHours: "Our robot team works 120 staff hours a week",
    payment: { value: "finance", quote: "want financing" }, authority: { value: "decide", quote: "I decide" },
    nextStep: { value: "trial", quote: "Pack glass bottles" } };
  const result = await getJobAdvice(work, signal, vi.fn().mockResolvedValue(answer({ deployment, question: null, facts: { ...facts, steps: ["Pack glass bottles"] } })));
  expect(result.preferences).toBeUndefined();
  expect(result.facts?.items).toEqual(["glass bottles"]);
});

it("suggests buying or financing from the description, never the choices that are not offered", async () => {
  const { readPreferences } = await import("../utils/deploymentPreferences");
  const read = (value: "finance" | "service" | "flexible", quote: string) => readPreferences(quote + ".", { items: [], presentation: [],
    acceptance: [], payment: { value, quote }, authority: null, nextStep: null, monthlyBudget: null, robotHours: null });
  expect(read("finance", "We want financing")).toEqual({ payment: "finance", fromDescription: ["payment"] });
  expect(read("service", "We want to rent a robot")).toBeUndefined();
  expect(read("flexible", "Whatever is cheaper")).toBeUndefined();
});

it("keeps the scale on monthly budgets and rejects ranges, partial costs, daily and impossible hours", async () => {
  const { readPreferences } = await import("../utils/deploymentPreferences");
  const read = (monthlyBudget: string, robotHours: string) =>
    readPreferences(monthlyBudget + ". " + robotHours, { items: [], presentation: [], acceptance: [],
      payment: null, authority: null, nextStep: null, monthlyBudget, robotHours });
  expect(read("Our budget is $1.5k/month", "One robot could run forty hours per week")).toMatchObject({ monthlyBudget: 1500, robotHours: 40 });
  expect(read("Our budget is $1,000 to $2,000 a month", "The robot could run 8 hours a day during the week")).toBeUndefined();
  expect(read("We can spend $700 a month on financing", "The robot could run 172 hours per week")).toBeUndefined();
  expect(read("Our monthly budget is $20 per item", "Five workers on the robot team work 100 hours a week")).toBeUndefined();
});
