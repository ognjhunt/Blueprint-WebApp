// @vitest-environment node
import { expect, it } from "vitest";
import { readBasis } from "../utils/jobEconomics";
import { assessJob, updateFor } from "../../client/src/lib/jobAssessment";
import { getJobAdvice } from "../utils/jobAdvice";

const empty = {
  crewNow: null, crewAfter: null, weeklyHours: null, shiftHours: null, shiftsPerWeek: null, hourlyWage: null,
  hourlyLimit: null, itemLimit: null, installationLimit: null, payroll: "unknown",
};
it("uses one source per role and distinguishes current crew, planned staffing and payroll", () => {
  const task = "Maximum $17 per robot hour, $9,500 for installation. Three staff at $22.50/hr. Five 8-hour shifts. One stays. The others keep their pay.";
  const roles = { ...empty, crewNow: { quote: "Three staff", count: 3 }, crewAfter: { quote: "One stays", count: 1 }, hourlyWage: "$22.50/hr", hourlyLimit: "$17 per robot hour",
    installationLimit: "$9,500", shiftHours: "8-hour shifts", shiftsPerWeek: "Five", payroll: "unchanged" };
  expect(readBasis(task, roles, "The others keep their pay")).toMatchObject({
    people: 3, after: 1, weekHours: 40, pay: 22.5, payroll: "unchanged",
    maximum: { value: 17, unit: "usd_robot_hour" }, setupMaximum: 9500 });
  expect(readBasis(task, roles, null)?.payroll).toBe("unknown");
  expect(readBasis(task + " 24 hours weekly", { ...roles, weeklyHours: "24 hours weekly" }, null)?.weekHours).toBeUndefined();
});

it.each([["$120 per hour","20 per hour"], ["$1,500", "$1"], ["$0.45", "45"], ["$20–$35", "$20"],
  ["$15k", "$15"], ["-$50", "$50"], ["$24 or $25", "$24 or $25"], ["100 units per day", "100 units"],
  ["Paid orders today", "$18 per hour"], ["$600 per week", "$600"]])("does not turn %s into a wage", (text, excerpt) => {
  expect(readBasis(text, { ...empty, hourlyWage: excerpt }, null)?.pay).toBeUndefined();
});
it("never conflates item and hourly ceilings", () => {
  const fields = { ...empty, itemLimit: "$0.125 per item" };
  const words = "Service $0.125 per item or $16 per hour";
  expect(readBasis(words, fields, null)?.maximum).toEqual({ unit: "usd_item", value: 0.125 });
  expect(readBasis(words, { ...fields, hourlyLimit: "$16 per hour" }, null)?.maximum).toBeUndefined();
});
it("reconciles two names for a team output while keeping salary out of the private record", async () => {
  const task = "Two people pack orders. 480 packed orders per shift. Goal 720 shipments per shift. 8 hours per shift. Pay $23 per hour. Some hours go away.";
  const result = { kind: "packing_kitting", goal: "output", uncertain: false, related: false, siteState: null,
    facts: { steps: ["pack orders"], constraints: [], quantities: [], secondary: [], bottlenecks: [], future: [],
      exceptions: [], retained: "Some hours go away" },
    basis: { ...empty, crewNow: { quote: "Two people", count: 2 }, hourlyWage: "$23 per hour", shiftHours: "8 hours per shift", payroll: "partial" },
    baseline: { quote: "480 packed orders per shift", value: 480, period: "shift", unit: "shipments" },
    target: { quote: "720 shipments per shift", value: 720, period: "shift", unit: "shipments" },
    approach: null, match: null, question: null, limitation: null };
  const review = await getJobAdvice(task, new AbortController().signal, async () => ({ status: "completed", output: [
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] }] }));
  const assessed = assessJob(task, "packing_kitting", { answer: "", priority: null }, {}, undefined, undefined, review);
  expect(assessed).toMatchObject({ targetPace: 90, check: { pay: 23, figures: { people: 2, perHour: 60 } }, limitedSavings: true, partialSavings: true });
  expect(assessed.requirements?.quantities).toContain("8 hours per shift");
  expect(JSON.stringify(updateFor(assessed, "packing_kitting", "self"))).not.toMatch(/23|basis/);
});

it("keeps a single notification phrase without copying rejected financial claims", async () => {
  const words = "Stack boxes at a maximum service spend of $24/hr.";
  async function run(match: string) {
    const result = { kind: "palletizing", goal: "unknown", uncertain: false, related: false, siteState: null,
      facts: { steps: ["Stack boxes"], constraints: [], quantities: [], secondary: [], bottlenecks: [], future: [], exceptions: [], retained: null },
      basis: { ...empty, hourlyLimit: "$24/hr" }, focus: { quote: "Stack boxes", label: "stacking boxes" },
      target: null, approach: null, match, question: null, limitation: null };
    return getJobAdvice(words, new AbortController().signal, async () => ({ status: "completed", output: [
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] }] }));
  }
  expect((await run("We’ll look for a provider that can stack without crushing boxes.")).match).toBe("stack without crushing boxes");
  expect((await run("stack boxes for $10")).match).toBe("help with stacking boxes within your service limit");
});

it("accepts sourced language for headcount and never overrides explicit digits with a model count", () => {
  for (const [quote, count] of [["a single handler", 1], ["a pair of cleaners", 2], ["just me", 1]] as const) {
    expect(readBasis(quote, { ...empty, crewNow: { quote, count } }, null)?.people).toBe(count);
  }
  for (const quote of ["2 workers", "a pair of cleaners", "20", "$20"]) {
    expect(readBasis("2 workers at $20", { ...empty, crewNow: { quote, count: 1 } }, null)?.people).toBeUndefined();
  }
});
