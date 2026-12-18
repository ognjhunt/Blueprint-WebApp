// @vitest-environment node
// The email-intent reading: what the reader sees, how a reading is scored and
// how two readers are combined. No model is called here.
import { expect, it } from "vitest";
import { readSignup, signupAxes, signupInput, signupQuestions, signupSchema, signupScore, summarizeSignup } from "../../scripts/qa/job-signup";
import type { Page } from "../../scripts/qa/job-proxy";

const answers = (level: string, decision: string) =>
  Object.fromEntries([...signupAxes.map(a => ["signup_" + a, { choice: level }]), ["signup_decision", { choice: decision }]]);

it("scores four reasons and the decision out of ten and refuses a reading it cannot place", () => {
  expect(signupScore(readSignup(answers("strong", "yes")))).toBe(10);
  expect(signupScore(readSignup(answers("missing", "no")))).toBe(0);
  // 4 × 1 + 1 = 5.
  expect(signupScore(readSignup(answers("partial", "maybe")))).toBe(5);
  expect(() => readSignup({ ...answers("strong", "yes"), signup_trust: { choice: "great" } })).toThrow(/Invalid/);
  expect(() => readSignup({})).toThrow(/Invalid/);
  expect(signupSchema.required).toEqual(signupQuestions.map(q => q.name));
});

it("shows the reader their own words and the page, and nothing about the case", () => {
  const page = { id: "case-x7", attempt: "a", mode: "reviewed", missed: ["priority"], visible: { answer: "Your bar: a robot that can fold towels.", diagram: null } } as unknown as Page;
  const seen = JSON.parse(signupInput("We fold towels by hand.", page));
  expect(seen).toEqual({ myJob: "We fold towels by hand.", page: "Your bar: a robot that can fold towels.", diagram: null });
  expect(JSON.stringify(seen)).not.toMatch(/case-x7|priority/);
});

it("averages two readers a page at a time and counts a yes only when both lean yes", () => {
  const row = (id: string, level: string, decision: string) => ({ id, page: "p", signup: readSignup(answers(level, decision)), why: {}, quote: {} });
  const summary = summarizeSignup([
    [row("a", "strong", "yes"), row("b", "partial", "maybe"), row("c", "strong", "yes")],
    [row("a", "strong", "yes"), row("b", "partial", "no")],
  ]);
  // Page c has one reader only and is left out. a: 10 and 10. b: 5 and 4.
  expect(summary.pages).toBe(2);
  expect(summary.per).toEqual([expect.objectContaining({ id: "a", score: 10 }), expect.objectContaining({ id: "b", score: 4.5 })]);
  expect(summary.mean).toBe(7.25);
  expect(summary.yes).toBe(0.5);
  expect(summary.no).toBe(0.5);
});
