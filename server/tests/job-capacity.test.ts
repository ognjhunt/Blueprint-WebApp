// @vitest-environment node
import { expect, it } from "vitest";
import { productionLimit } from "../../client/src/lib/jobAssessment";
import { readCapacity } from "../utils/jobCapacity";

const target = { period: "shift" as const, quote: "90 parts per shift", unit: "parts", value: 90 };
const source = "Two stations operate independently. Each finishes one part every 12 minutes. The old process took 45 seconds.";
const raw = { mode: "fixed_cycle", batch: "one part", parallel: "Two stations", duration: "12 minutes", period: "minute" };
const capacity = readCapacity(source, raw, target);
const review = { question: null, target, capacity, basis: { shiftHours: 8, payroll: "unchanged" as const } };

it("distinguishes the equipment ceiling from current output and the required pace", () => {
  expect(productionLimit(review, 7.5)).toMatchObject({ maximum: 80, exceeds: true, requested: 90 });
  expect(productionLimit(review, 11)).toBeUndefined();
  expect(productionLimit({ ...review, basis: undefined })).toBeUndefined();
  expect(productionLimit({ ...review, target: { ...target, value: 80 } })?.exceeds).toBe(false);
});

it("does not multiply an aggregate line rate or confuse batch time with throughput", () => {
  const line = { mode: "line_rate", batch: "12 parts per hour", period: "hour", duration: null, parallel: null };
  const stage = readCapacity("Both stations together can process at most 12 parts per hour.", line, target);
  expect(productionLimit({ ...review, capacity: stage })).toMatchObject({ maximum: 96, exceeds: false });
  expect(readCapacity("Two stations. 12 parts per hour", { ...line, parallel: "Two stations" }, target)).toBeUndefined();
  expect(readCapacity("12 crates per hour", { ...line, batch: "12 crates per hour" }, target)).toBeUndefined();
  expect(readCapacity("12 parts per hour", { ...line, period: "minute" }, target)).toBeUndefined();
});
it.each([{ duration: "2 minutes" }, { duration: "12 seconds" }, { duration: "45 seconds" },
  { parallel: null }, { period: "second" }, { batch: "two parts" }])("rejects unsafe or incomplete operands %o", change => {
  expect(readCapacity(source, { ...raw, ...change }, target)).toBeUndefined();
});
it("bounds whole batches in a shift and uses sustained throughput over an hour", () => {
  for (const parallel of [1,2,3,4]) for (const batch of [1,3,12]) for (const minutes of [3,7,13,90]) {
    const stage = { mode: "fixed_cycle" as const, seconds: minutes * 60, parallel, batch, quotes: [] };
    const result = productionLimit({ ...review, capacity: stage });
    expect(result?.maximum).toBe(parallel * batch * Math.floor(480 / minutes));
    const hourly = productionLimit({ ...review, target: { ...target, period: "hour" }, capacity: stage });
    expect(hourly?.maximum).toBeCloseTo(60 * parallel * batch / minutes);
  }
});

it("uses the same corrected schedule for a weekly ceiling and the gap to target", () => {
  const weekly = { ...review, basis: { ...review.basis, weekHours: 40 },
    target: { ...target, value: 350, period: "week" as const } };
  expect(productionLimit(weekly)).toMatchObject({ maximum: 400, gap: 0, exceeds: false });
  expect(productionLimit(weekly, 7.5, 30)).toMatchObject({ maximum: 300, gap: 50, exceeds: true });
});

it.each([["box", "boxes"], ["tray", "trays"], ["assembly", "assemblies"], ["batch", "batches"]])(
  "keeps one %s per cycle comparable with a goal in %s", (item, units) => {
    const batch = "one " + item;
    const task = source.replace("one part", batch);
    const stage = readCapacity(task, { ...raw, batch }, { ...target, unit: units });
    expect(stage).toMatchObject({ batch: 1, parallel: 2, seconds: 720 });
    expect(readCapacity(task, { ...raw, batch }, { ...target, unit: "cases" })).toBeUndefined();
  });
