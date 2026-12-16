/**
 * The robot's pace on an offer (owner, 2026-12-16): how many items an hour the company's robot does, its own figure and
 * optional. An offer saved before reads and hashes exactly as it did; a set pace is kept last in the terms.
 */
import { describe, expect, it } from "vitest";
import { ITEMS_PER_HOUR_MAX, itemsPerHourLine, sanitizePilotOfferBody, type PilotOfferTerms } from "@/lib/pilotOffers";

const TERMS = { weeks: 6, sitePays: { kind: "by_robot" }, siteProvides: ["floor_space"], earliestStart: "within_month",
  afterPilot: "per_hour", paysOnceAtRate: true, fleet: [{ kind: "humanoid", rates: { hour: 18 } }] };
const body = (more: Record<string, unknown> = {}) => ({ kinds: ["packing_kitting"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: { ...TERMS, ...more } });

describe("an offer's itemsPerHour", () => {
  it("is left out when absent, so an offer saved before keeps its exact shape", () => {
    expect(JSON.stringify(sanitizePilotOfferBody(body())!.terms)).toBe(JSON.stringify(TERMS));
  });

  it("is kept when a whole number from 1 to the maximum, last in key order whatever order it came in", () => {
    for (const pace of [1, 45, ITEMS_PER_HOUR_MAX]) {
      const terms = sanitizePilotOfferBody({ ...body(), terms: { itemsPerHour: pace, ...TERMS } })!.terms;
      expect(terms.itemsPerHour).toBe(pace);
      expect(Object.keys(terms).at(-1)).toBe("itemsPerHour");
    }
  });

  it("refuses the body for any other value", () => {
    for (const bad of [0, -1, 4.5, ITEMS_PER_HOUR_MAX + 1, Number.NaN, Infinity, "45", null, true, {}])
      expect(sanitizePilotOfferBody(body({ itemsPerHour: bad })), String(bad)).toBeNull();
  });

  it("reads as a short line, or null when unset", () => {
    expect(itemsPerHourLine({ itemsPerHour: 45 })).toBe("Up to 45 an hour");
    expect(itemsPerHourLine({ itemsPerHour: 12_000 })).toBe("Up to 12,000 an hour");
    expect(itemsPerHourLine({} as PilotOfferTerms)).toBeNull();
  });
});
