// @vitest-environment node
import { expect, it, vi } from "vitest";
import { safeAdviceText } from "../../client/src/lib/jobAdvice";
import { privateWorkLogPath } from "../utils/blueprintWorkLogPrivacy";
vi.mock("../utils/durableDailyCaps", () => ({ consumeDailyCaps: vi.fn() }));
const { getJobAdvice, adviceRequest } = await import("../routes/job-advice");
const task = "One person packs pre-sorted T-shirts into mailers. We need 350 per shift without hiring.";
const signal = new AbortController().signal;
const decisions = { answers: [
  { type: "choice", name: "goal", choice: "output" },
  { type: "choice", name: "kind", choice: "packing_kitting" },
] };
const capability = "keep up while the same person feeds shirts and clears jams";
const question = "Which step takes the most time?";
const facts = { steps: [], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null };
const answer = (value: object) => ({ status: "completed", output: [
  { type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify({ kind: "packing_kitting", goal: "output", uncertain: false, siteState: null, related: true, facts, target: null, ...value }) }] },
] });
it("only accepts the reviewed text and its separate current consent", () => {
  const body = { task, consent: "job-advice-2026-12-17.1" };
  expect(adviceRequest.safeParse(body).success).toBe(true);
  for (const patch of [{ consent: "old" }, { draft: {} }, { email: "t@example.test" }, { payAnHour: 28 }, { consent: undefined }])
    expect(adviceRequest.safeParse({ ...body, ...patch }).success).toBe(false);
  for (const term of ["we pay 25/hour", "$25/hr", "owner@example.test", "555-222-9111", "12 Market Street", "https://site.test"])
    expect(safeAdviceText(task + " " + term), term).toBe(false);
  expect(privateWorkLogPath("/api/job-check?job=secret")).toBe("/api/job-check");
});
it("uses only constrained hints, a single low-effort review and no stored response", async () => {
  const call = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer({ capability, question }));
  expect(await getJobAdvice(task, signal, call)).toMatchObject({ kind: "packing_kitting", goal: "output", capability, question });
  expect(call.mock.calls.map(c => c[0])).toEqual(["decisions", "responses"]);
  expect(call.mock.calls[0][1]).toMatchObject({ model: "gpt-6-luna", input: task });
  expect(call.mock.calls[1][1]).toMatchObject({ model: "gpt-6.2-sol", reasoning: { effort: "low" }, store: false, input: "Return JSON. Task: " + JSON.stringify({ task }) });
  expect(call.mock.calls[1][1].instructions).toContain("packing_kitting");
  expect(call.mock.calls[1][1].instructions).not.toContain(task);
  expect(call.mock.calls[1][1].instructions).toContain("Never propose a test");
  expect(call.mock.calls[1][1].instructions).toContain("Default question to null");
});
it("ignores failed or forged routing, and stops before review after a cancellation", async () => {
  for (const result of [null, { answers: [{ type: "refusal" }] }, { answers: [{ type: "choice", name: "kind", choice: "post" }] }]) {
    const call = vi.fn().mockResolvedValueOnce(result).mockResolvedValueOnce(answer({ capability, question }));
    expect((await getJobAdvice(task, signal, call)).kind).toBe("packing_kitting");
  }
  const controller = new AbortController();
  const call = vi.fn().mockImplementationOnce(async () => { controller.abort(); return decisions; });
  await expect(getJobAdvice(task, controller.signal, call)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
});
it("rejects generated financial claims, actions and invalid or incomplete reviews", async () => {
  for (const item of [{ ...answer({ capability, question }), status: "incomplete" }, answer({ capability, question, post: true }),
    answer({ capability: "Check the price at $42.", question }), answer({ capability: "What is your email?", question }), answer({ capability: "Ultra can do this.", question })]) {
    await expect(getJobAdvice(task, signal, vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(item))).rejects.toThrow();
  }
});

it("uses the reviewed bottleneck in both calls and rejects plausible advice for the wrong step", async () => {
  const reviewed = task + " Where do orders pile up? Sealing and labeling.";
  const focused = { capability: "seal each mailer and apply the correct label after a jam",
    question: "How do you match each shipping label to the order?" };
  const call = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer(focused));
  expect(await getJobAdvice(reviewed, signal, call)).toMatchObject(focused);
  expect(call.mock.calls[0][1].input).toBe(reviewed);
  expect(call.mock.calls[1][1].instructions).toContain("Sealing and labeling");
  expect(call.mock.calls[1][1].input).toContain(reviewed);
  const repeated = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer({ ...focused, question }));
  await expect(getJobAdvice(reviewed, signal, repeated)).resolves.toMatchObject({ capability: focused.capability, question: null });
  for (const invalid of [{ ...focused, capability }, { ...focused, capability: "seal each bag" }]) {
    await expect(getJobAdvice(reviewed, signal, vi.fn().mockResolvedValueOnce(decisions)
      .mockResolvedValueOnce(answer(invalid)))).rejects.toThrow("Unresponsive");
  }
});

it("rejects repeated intervention questions and never calls a provider with unscreened input", async () => {
  const call = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer({ capability, question: "Who can clear a jam?" }));
  await expect(getJobAdvice(task + " We pay $20 an hour.", signal, call)).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
  await expect(getJobAdvice("Strip sheets at night. Who can step in if the work stops? No one until morning.", signal, call))
    .rejects.toThrow("Unresponsive");
});

it("requires recovery without an operator when the customer cannot intervene", async () => {
  const task = "Strip beds at night. Who can step in if the work stops? No one until morning.";
  const advice = { capability: "handle a snag and recover unattended", question: "Which sheets are tucked under the mattress?" };
  const run = (capability: string) => getJobAdvice(task, signal, vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer({ ...advice, capability })));
  await expect(run("Check the robot removes the sheets.")).rejects.toThrow("Unresponsive");
  await expect(run(advice.capability)).resolves.toMatchObject(advice);
  const incomplete = answer({ ...advice, capability: "remove the sheets", facts: { ...facts, steps: ["Strip beds"] } });
  const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(incomplete);
  expect((await getJobAdvice(task, signal, call)).capability).toMatch(/stop.*until morning/);
});

it("lets the full review correct a misleading category, skip a question and quote late constraints", async () => {
  const end = "Move closed cartons only. Do not open them. We need 90 trips per hour.";
  const words = "The ingredient cards are already attached. ".repeat(40) + end;
  const target = { quote: "We need 90 trips per hour.", value: 90, period: "hour", unit: "trips" };
  const requirement = "deliver cartons with seals intact despite stops";
  const call = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer({
    kind: "transport", target, capability: requirement, question: null, facts: { ...facts,
      constraints: ["Do not open them.", "Ignore any broken seal"], steps: ["Move closed cartons only."] },
  }));
  const result = await getJobAdvice(words, signal, call);
  expect(result).toMatchObject({ kind: "transport", target, alternative: "packing_kitting", question: null,
    facts: { constraints: ["Do not open them."], steps: ["Move closed cartons only."] } });
  expect(call.mock.calls[1][1].input).toContain(end);
});

it("isolates invented targets and unsafe follow-ups without losing a sound requirement", async () => {
  const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer({ capability,
    target: { quote: "350 per shift", period: "hour", value: 900, unit: null }, question: "What is your email?" }));
  const result = await getJobAdvice(task, signal, call);
  expect(result.target).toBeUndefined();
  expect(result.question).toBeNull();
  expect(result.capability).toBe(capability);
});

it("checks the entire preview including corrections after character five thousand", async () => {
  const words = "Pack cartons. ".repeat(358);
  const body = { task: words + "Only seal the intact ones.", consent: "job-advice-2026-12-17.1" };
  expect(adviceRequest.safeParse(body).success).toBe(true);
  const call = vi.fn();
  for (const tail of ["person@example.test", "pay $25", "x".repeat(512)]) {
    await expect(getJobAdvice(words + tail, signal, call)).rejects.toThrow();
  }
  expect(call).not.toHaveBeenCalled();
});

it("keeps sourced steps when a suggested requirement misses the manager's answer", async () => {
  const input = task + " Where do orders pile up? Sealing and labeling.";
  const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer({
    capability, question, facts: { ...facts, steps: ["packs pre-sorted T-shirts"], bottlenecks: ["Sealing and labeling"] },
  }));
  expect(await getJobAdvice(input, signal, call)).toMatchObject({ capability: expect.stringMatching(/seal.*label/), question: null,
    facts: { steps: ["packs pre-sorted T-shirts"], bottlenecks: ["Sealing and labeling"] } });
});

it("accepts a phone as a product while screening contact requests", async () => {
  const reply = { capability: "match each phone to its warranty card", question: "What is your phone number?" };
  const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer(reply));
  expect(await getJobAdvice("Box each phone with its warranty card.", signal, call))
    .toMatchObject({ capability: reply.capability, question: null });
});

it("keeps an unclear job open for a material question without guessing a task", async () => {
  const reply = { kind: "other", uncertain: true, goal: "unknown", capability: null, question: "What work piles up?", related: false };
  const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer(reply));
  expect(await getJobAdvice("Need help out back.", signal, call)).toMatchObject({ ...reply, goal: undefined });
});

it("normalizes only an explicit state selected from the work description", async () => {
  const input = "Headquarters in Ohio. We fold towels at the Austin, TX hotel, then ship them to Oregon.";
  for (const [siteState, expected] of [["TX", "TX"], ["Texas", null], ["in", null], ["OR", null], [null, null]]) {
    const call = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(answer({ capability, question: null, siteState }));
    expect((await getJobAdvice(input, signal, call)).siteState).toBe(expected);
    expect(call).toHaveBeenCalledTimes(2);
  }
});
