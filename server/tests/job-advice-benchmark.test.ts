// @vitest-environment node
import { expect, it } from "vitest";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { scenarios } from "../../scripts/qa/job-advice-cases";
import { comparison, costUsd, prepare } from "../../scripts/qa/job-advice-benchmark";

it("screens every synthetic job without leaking reference labels, grading notes or pay", () => {
  expect(new Set(scenarios.map(s => s.words)).size).toBeGreaterThanOrEqual(100);
  expect(scenarios.filter(s => s.words.length >= 1500).length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...scenarios.map(s => s.words.length))).toBe(5000);
  expect(new Set(scenarios.map(s => s.id)).size).toBe(scenarios.length);
  expect(new Set(scenarios.map(s => s.kind))).toEqual(new Set(PILOT_OFFER_JOB_TYPES));
  for (const s of scenarios) {
    const { task } = prepare(s);
    expect(task).not.toContain(s.focus);
    if (s.answer) expect(task).toContain(s.answer);
    for (const [, amount] of s.words.matchAll(/\$(\d+)/g)) expect(task).not.toMatch(new RegExp("\\b" + amount + "\\b|\\$"));
    if (s.overrides) expect(task).toContain("60 completed per hour as a team");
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
