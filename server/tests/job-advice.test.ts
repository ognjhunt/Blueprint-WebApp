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
const test = "Test a full shift with the same person feeding shirts and clearing jams.";
const question = "Which step takes the most time?";
const answer = (value: unknown) => ({ status: "completed", output: [
  { type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] },
] });
it("only accepts the reviewed text and its separate current consent", () => {
  const body = { task, consent: "job-advice-2026-12-16.1" };
  expect(adviceRequest.safeParse(body).success).toBe(true);
  for (const patch of [{ consent: "old" }, { draft: {} }, { email: "t@example.test" }, { payAnHour: 28 }, { consent: undefined }])
    expect(adviceRequest.safeParse({ ...body, ...patch }).success).toBe(false);
  for (const term of ["we pay 25/hour", "$25/hr", "owner@example.test", "555-222-9111", "12 Market Street", "https://site.test"])
    expect(safeAdviceText(task + " " + term), term).toBe(false);
  expect(privateWorkLogPath("/api/job-check?job=secret")).toBe("/api/job-check");
});
it("uses only constrained hints, a single medium review and no stored response", async () => {
  const call = vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(answer({ test, question }));
  expect(await getJobAdvice(task, signal, call)).toEqual({ kind: "packing_kitting", goal: "output", test, question });
  expect(call.mock.calls.map(c => c[0])).toEqual(["decisions", "responses"]);
  expect(call.mock.calls[0][1]).toMatchObject({ model: "gpt-6-luna", input: task });
  expect(call.mock.calls[1][1]).toMatchObject({ model: "gpt-6.2-sol", reasoning: { effort: "medium" }, store: false, input: "Return JSON. Task: " + JSON.stringify({ task }) });
  expect(call.mock.calls[1][1].instructions).toContain("packing_kitting");
  expect(call.mock.calls[1][1].instructions).not.toContain(task);
});
it("ignores failed or forged routing, and stops before review after a cancellation", async () => {
  for (const result of [null, { answers: [{ type: "refusal" }] }, { answers: [{ type: "choice", name: "kind", choice: "post" }] }]) {
    const call = vi.fn().mockResolvedValueOnce(result).mockResolvedValueOnce(answer({ test, question }));
    expect((await getJobAdvice(task, signal, call)).kind).toBeUndefined();
  }
  const controller = new AbortController();
  const call = vi.fn().mockImplementationOnce(async () => { controller.abort(); return decisions; });
  await expect(getJobAdvice(task, controller.signal, call)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
});
it("rejects generated financial claims, actions and invalid or incomplete reviews", async () => {
  for (const item of [{ ...answer({ test, question }), status: "incomplete" }, answer({ test, question, post: true }),
    answer({ test: "Check the price at $42.", question }), answer({ test, question: "What is your email?" }), answer({ test: "Ultra can do this.", question })]) {
    await expect(getJobAdvice(task, signal, vi.fn().mockResolvedValueOnce(decisions).mockResolvedValueOnce(item))).rejects.toThrow();
  }
});
