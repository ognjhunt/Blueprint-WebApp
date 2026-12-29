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

it("reads hours and pay the way a manager types them, and never part of a longer number", () => {
  const job = "One person, forty hours a week, I pay him 14 bucks an hour.";
  expect(readBasis(job, { ...empty, weeklyHours: "forty hours a week", hourlyWage: "14 bucks an hour" }, null)).toMatchObject({ weekHours: 40, pay: 14 });
  // A ten followed by a unit is a different number. A truncated quote must not shorten it.
  expect(readBasis("About forty-five hours a week.", { ...empty, weeklyHours: "forty" }, null)?.weekHours).toBeUndefined();
  expect(readBasis("About twenty five hours a week.", { ...empty, weeklyHours: "twenty" }, null)?.weekHours).toBeUndefined();
  // Money in words is never a count of hours, and pay is never read from a spelled number.
  expect(readBasis("It costs us forty bucks a week.", { ...empty, weeklyHours: "forty bucks a week" }, null)?.weekHours).toBeUndefined();
  expect(readBasis("I pay forty an hour.", { ...empty, hourlyWage: "forty an hour" }, null)?.pay).toBeUndefined();
  // Minutes a day make a week when the total is a whole half hour.
  expect(readBasis("30 minutes a day, 6 days a week", { ...empty, dailyHours: "30 minutes", daysPerWeek: "6 days a week" }, null)?.weekHours).toBe(3);
});

it.each([
  ["Mon–Fri", 40], ["Tuesday through Saturday", 40], ["Fri to Mon", 32],
  ["Monday, Wednesday and Friday", 24], ["Mon & Thu", 16], ["Tue, Tue and Thu", 16],
  ["Monday or Friday", undefined], ["some Saturdays", undefined], ["every other Friday", undefined],
  ["variable days", undefined],
])("derives a working week from a sourced calendar: %s", (days, hours) => {
  const role = { ...empty, shiftHours: "eight-hour shift", shiftsPerWeek: days };
  expect(readBasis("One eight-hour shift " + days, role, null)?.weekHours).toBe(hours);
  expect(readBasis("One eight-hour shift on demand", role, null)?.weekHours).toBeUndefined();
});

it("preserves an aspirational goal without requiring impossible output for a private match", async () => {
  const words = "Three parallel stations. Each station makes 6 tiles every 2 hours. " +
    "We work an 8-hour shift Tuesday through Saturday. Our team finishes 48 tiles per shift. We'd like 80. " +
    "One person earns $18 per hour. Nobody loses paid hours. Budget $22 per robot hour.";
  const data = { kind: "machine_tending", uncertain: false, related: false, goal: "output", siteState: null,
    approach: "An arm could shorten delays when moving tiles.", limitation: null, match: null, question: null,
    facts: { steps: ["moving tiles"], constraints: [], quantities: [], secondary: [], bottlenecks: [], future: [],
      exceptions: [], retained: "Nobody loses paid hours" },
    basis: { ...empty, crewNow: { count: 1, quote: "One person" }, hourlyWage: "$18 per hour", payroll: "unchanged",
      shiftHours: "8-hour shift", shiftsPerWeek: "Tuesday through Saturday", hourlyLimit: "$22 per robot hour" },
    capacity: { mode: "fixed_cycle", period: "hour", duration: "2 hours", parallel: "Three parallel stations", batch: "6 tiles" },
    baseline: { quote: "48 tiles per shift", period: "shift", value: 48, unit: "tiles" },
    target: { quote: "We'd like 80", period: "shift", value: 80, unit: null } };
  const run = (input: typeof data) => getJobAdvice(words, new AbortController().signal, async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(input) }] }] }));
  const review = await run(data);
  const result = assessJob(words, "machine_tending", { answer: "", priority: null }, {}, undefined, undefined, review);
  expect(result).toMatchObject({ targetPace: 10, check: { figures: { perHour: 6, weekHours: 40 }, pay: 18 },
    limit: { maximum: 72, exceeds: true }, comparison: { target: 10, rate: 22, exceeds: true } });
  expect(result.suggested).toEqual({ barrier: "price", maximum: { unit: "usd_robot_hour", value: 22 } });
  expect(result.requirements?.quantities).toEqual(expect.arrayContaining(["We'd like 80","6 tiles","2 hours","Three parallel stations"]));
  expect(JSON.stringify(updateFor(result, "machine_tending", "self"))).not.toContain("$18");
  for (const change of [{ value: 8 }, { period: "week" }, { quote: "18", value: 18 }, { quote: "80 widgets" }]) {
    expect((await run({ ...data, target: { ...data.target, ...change } })).target).toBeUndefined();
  }
});

it.each(["35 cents per item", "35¢ per item"])("normalizes a stated %s and setup shorthand without leaking pricing into the task", price => {
  const task = "Pack cartons. We would pay " + price + " and up to $12.5K for setup.";
  const basis = readBasis(task, { ...empty, itemLimit: price, installationLimit: "$12.5K" }, null);
  expect(basis).toMatchObject({ maximum: { unit: "usd_item", value: 0.35 }, setupMaximum: 12500 });
  const record = assessJob(task, "packing_kitting", { priority: null, answer: "" }, {}, undefined, undefined, { question: null, basis });
  expect(record.suggested).toEqual({ barrier: "price", maximum: basis!.maximum, setupMaximum: 12500 });
  expect(record.description).not.toMatch(/35|¢|12\.5/);
  expect(record.reviewTask).toContain(price);
});

it("keeps the scale attached to a price and checks units after a currency word", () => {
  const task = "Setup $12K. Limit 30 cents per item. We pay 850 dollars per week.";
  expect(readBasis(task, { ...empty, itemLimit: "30", installationLimit: "$12", hourlyWage: "850 dollars" }, null))
    .toMatchObject({ maximum: undefined, setupMaximum: undefined, pay: undefined });
  expect(readBasis(task, { ...empty, hourlyLimit: "30 cents" }, null)?.maximum).toBeUndefined();
});

it("prices a quality project with retained payroll without assuming a throughput gain", () => {
  const task = "Grade fruit. Staff stay on payroll. We can pay $18 per robot hour.";
  const basis = readBasis(task, { ...empty, hourlyLimit: "$18 per robot hour", payroll: "unchanged" }, "Staff stay on payroll");
  const a = assessJob(task, "sorting", { priority: "quality", answer: "" }, {}, undefined, undefined, { question: null, basis });
  expect(a.comparison).toMatchObject({ output: false, rate: 18, target: undefined });
});

it.each([
  ["5 hours", "every day of the week", 35], ["5 hours", "every Tuesday and every Friday", 10],
  ["5 hours", "every other Tuesday", undefined], ["5 hours", "most days of the week", undefined],
] as const)("reads plainly stated days for %s on %s", (dailyHours, daysPerWeek, total) => {
  const task = `One person spends ${dailyHours} on this ${daysPerWeek}.`;
  expect(readBasis(task, { ...empty, dailyHours, daysPerWeek }, null)?.weekHours).toBe(total);
});

it("uses one ordinary shift on each stated day only when no count of shifts is given", () => {
  const task = "Each works 8 hours a day, five days a week. We run 10 shifts a week.";
  const inputs = { ...empty, shiftHours: "8 hours a day", daysPerWeek: "five days a week" };
  expect(readBasis(task, inputs, null)?.weekHours).toBe(40);
  expect(readBasis(task, { ...inputs, shiftsPerWeek: "10 shifts" }, null)?.weekHours).toBe(80);
  expect(readBasis(task, { ...inputs, shiftsPerWeek: "several shifts" }, null)?.weekHours).toBeUndefined();
  expect(readBasis(task, { ...inputs, daysPerWeek: "most days" }, null)?.weekHours).toBeUndefined();
});

it.each([
  ["90 minutes", "every weekday", 7.5], ["3 hours","Monday through Friday",15],
  ["3 hours","Saturday to Tuesday",12], ["2 hours","four days a week",8],
  ["3 hours","weekends",undefined], ["2 hours","most weekdays",undefined],
  ["3 hours","daily", undefined], ["3 hours",null,undefined],
] as const)("computes task time for %s on %s without borrowing the shift schedule", (dailyHours,daysPerWeek,total) => {
  const task = `I spend ${dailyHours} on this ${daysPerWeek ?? ""}. We run 10 shifts a week, 8 hours each.`;
  const inputs = { ...empty, dailyHours, daysPerWeek, shiftsPerWeek:"10 shifts", shiftHours:"8 hours" };
  const read = readBasis(task, inputs, null);
  expect(read?.weekHours).toBe(total);
  expect(read?.shiftHours).toBe(8);
  if (total) expect(readBasis(task + " 25 hours weekly", { ...inputs, weeklyHours:"25 hours weekly" }, null)?.weekHours).toBeUndefined();
});

it.each([
  ["90 minutes a week", 1.5], ["about 90 mins a week", 1.5], ["150 minutes weekly", 2.5], ["6000 minutes a week", 100],
  ["forty hours a week", 40], ["40 hours a week", 40], ["37.5 hours weekly", 37.5], ["5 hrs a week", 5], ["90 hours a week", 90],
])("reads the hours a week in the unit they are said in: %s", (words, weekHours) => {
  const task = `One person mops the lobby, ${words}.`;
  expect(readBasis(task, { ...empty, weeklyHours: words }, null)?.weekHours).toBe(weekHours);
});

it("agrees a weekly figure in minutes with a daily one", () => {
  const task = "30 minutes a day, 6 days a week, 180 minutes a week.";
  expect(readBasis(task, { ...empty, dailyHours: "30 minutes a day", daysPerWeek: "6 days a week", weeklyHours: "180 minutes a week" }, null)?.weekHours).toBe(3);
});

// More than a week has: one person's week is not it, and it is not set aside for the daily figures beside it.
it("gives no hours a week when the weekly figure is more than a week has", () => {
  const team = "Our team works 200 hours a week, 8 hours a day, 5 days a week.";
  expect(readBasis(team, { ...empty, weeklyHours: "200 hours a week" }, null)?.weekHours).toBeUndefined();
  expect(readBasis(team, { ...empty, weeklyHours: "200 hours a week", dailyHours: "8 hours a day", daysPerWeek: "5 days a week" }, null)?.weekHours)
    .toBeUndefined();
});

it("retains verified workdays for a follow-up even before the visitor supplies daily hours", () => {
  expect(readBasis("We do this on weekdays.", { ...empty, daysPerWeek: "weekdays" }, null)?.daysPerWeek).toBe(5);
  expect(readBasis("We do this sometimes.", { ...empty, daysPerWeek: "weekdays" }, null)?.daysPerWeek).toBeUndefined();
});
