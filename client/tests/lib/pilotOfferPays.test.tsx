/**
 * What the site pays, in the units AI-robot companies charge in (an option for the owner, 2026-12-06): per robot-hour and per item beside
 * nothing, one total and a month, a minimum of robot-hours a month (per robot-hour only) and a one-time set-up amount.
 * Tested against the published terms in `docs/reference/ai-robot-deployment-companies.md` (Tutor, CloudChef, Humanoid as a
 * Service). An offer saved before reads exactly as it did.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PilotTerms } from "@/components/site/PilotTerms";
import { PilotSheet } from "@/components/site/PilotSheet";
import {
  COMPANY_OWN_FIGURE, PILOT_MONTH_HOURS_MAX, isPilotSitePays, pilotTermFacts, sanitizePilotOfferBody, sanitizePilotSheet,
  sitePaysInWords, sitePaysMoreLines, type PilotOfferTerms, type PilotSitePays,
} from "@/lib/pilotOffers";
import { priceFindings } from "../../../scripts/qa/price-statements";

const TERMS: PilotOfferTerms = { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month",
  afterPilot: "per_hour" };
const body = (sitePays: unknown) => ({ kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { ...TERMS, sitePays } });
const pays = (terms: PilotOfferTerms, reader: "site" | "company" | "both" = "site") =>
  pilotTermFacts(terms, reader).find(fact => fact.key === "pays")!;
// Tutor Intelligence: "$14–18 per robot-hour", "Minimum 80 hours per month", "$10K flat implementation".
const TUTOR: PilotSitePays = { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 80, setUp: 10_000 };

describe("screening what the site pays", () => {
  it("takes per robot-hour and per item ranges, with cents, and the two extras where they belong", () => {
    for (const good of [TUTOR, { kind: "per_robot_hour", low: 12, high: 16 }, { kind: "per_item", low: 0.05, high: 0.12 },
      { kind: "per_item", low: 0.01, high: 10_000 }, { kind: "per_robot_hour", low: 9_999.99, high: 10_000 },
      { kind: "monthly", low: 2_500, high: 2_500, setUp: 15_000 }, { kind: "once", low: 5_000, high: 8_000, setUp: 0.5 },
      { kind: "per_item", low: 0.3, high: 0.3, setUp: 10_000_000 }, { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 1 },
      { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: PILOT_MONTH_HOURS_MAX }])
      expect(isPilotSitePays(good), JSON.stringify(good)).toBe(true);
  });

  it("refuses an unknown way, a range out of bounds or upside down, and an extra where it does not belong or out of bounds", () => {
    for (const bad of [{ kind: "per_hour", low: 14, high: 18 }, { kind: "per_robot_hour", low: 18, high: 14 },
      { kind: "per_robot_hour", low: 0, high: 18 }, { kind: "per_robot_hour", low: 14, high: 10_000.01 },
      { kind: "per_item", low: 0.001, high: 0.12 }, { kind: "per_item", low: 0.05, high: 10_001 },
      { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 0 }, { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 80.5 },
      { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: PILOT_MONTH_HOURS_MAX + 1 },
      { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: "80" }, { kind: "monthly", low: 900, high: 900, minMonthHours: 80 },
      { kind: "per_item", low: 0.05, high: 0.12, minMonthHours: 80 }, { kind: "once", low: 5_000, high: 8_000, setUp: 0 },
      { kind: "once", low: 5_000, high: 8_000, setUp: 10_000_001 }, { kind: "once", low: 5_000, high: 8_000, setUp: 4_155_501.99 },
      { kind: "per_robot_hour", low: 14, high: 18, setUp: "10000" }])
      expect(isPilotSitePays(bad), JSON.stringify(bad)).toBe(false);
    // An offer whose figure is malformed is not read at all, never shown with a wrong figure.
    expect(sanitizePilotOfferBody(body({ kind: "per_item", low: 0.05, high: 0.12, minMonthHours: 80 }))).toBeNull();
  });

  it("keeps an extra only when it is set, and drops any other key, so an offer saved before keeps its exact shape", () => {
    expect(sanitizePilotOfferBody(body({ kind: "once", low: 5_000, high: 8_000 }))!.terms.sitePays).toEqual({ kind: "once", low: 5_000, high: 8_000 });
    expect(Object.keys(sanitizePilotOfferBody(body({ kind: "monthly", low: 900, high: 900, note: "x" }))!.terms.sitePays))
      .toEqual(["kind", "low", "high"]);
    expect(JSON.stringify(sanitizePilotOfferBody(body(TUTOR))!.terms.sitePays))
      .toBe('{"kind":"per_robot_hour","low":14,"high":18,"minMonthHours":80,"setUp":10000}');
    expect(sanitizePilotOfferBody(body({ kind: "nothing" }))!.terms.sitePays).toEqual({ kind: "nothing" });
  });
});

describe("the words of what the site pays", () => {
  it("says each way in plain words, in the existing money format", () => {
    expect(sitePaysInWords(TUTOR)).toBe("$14 to $18 per robot-hour");
    expect(sitePaysMoreLines(TUTOR)).toEqual(["Minimum 80 hours a month", "One-time set-up: $10,000"]);
    expect(sitePaysInWords({ kind: "per_robot_hour", low: 12, high: 12 })).toBe("$12 per robot-hour");
    expect(sitePaysInWords({ kind: "per_item", low: 0.05, high: 0.12 })).toBe("$0.05 to $0.12 per item");
    expect(sitePaysInWords({ kind: "per_item", low: 1, high: 1.5 })).toBe("$1.00 to $1.50 per item");
    expect(sitePaysMoreLines({ kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 1 })).toEqual(["Minimum 1 hour a month"]);
    expect(sitePaysMoreLines({ kind: "monthly", low: 2_500, high: 2_500, setUp: 2_500.5 })).toEqual(["One-time set-up: $2,500.50"]);
    expect(sitePaysInWords({ kind: "once", low: 5_000, high: 8_000 })).toBe("$5,000 to $8,000 in total");
    expect(sitePaysInWords({ kind: "monthly", low: 900, high: 900 })).toBe("$900 a month");
    expect(sitePaysInWords({ kind: "nothing" })).toBeNull();
    expect(sitePaysInWords({ kind: "per_item", low: 0.12, high: 0.05 } as PilotSitePays)).toBeNull();
  });

  it("gives the extras under the figure for every reader, the note that it is the company's own wherever a site reads it", () => {
    const terms = { ...TERMS, sitePays: TUTOR };
    expect(pays(terms)).toEqual({ key: "pays", label: "Cost to you", value: "$14 to $18 per robot-hour",
      more: ["Minimum 80 hours a month", "One-time set-up: $10,000"], note: COMPANY_OWN_FIGURE });
    expect(pays(terms, "both")).toMatchObject({ label: "Site pays", note: COMPANY_OWN_FIGURE, more: ["Minimum 80 hours a month", "One-time set-up: $10,000"] });
    expect(pays(terms, "company")).toEqual({ key: "pays", label: "Site pays", value: "$14 to $18 per robot-hour",
      more: ["Minimum 80 hours a month", "One-time set-up: $10,000"] });
    // An offer saved before: no extras, exactly the fact it was.
    expect(pays({ ...TERMS, sitePays: { kind: "once", low: 5_000, high: 8_000 } })).toEqual({ key: "pays", label: "Cost to you",
      value: "$5,000 to $8,000 in total", note: COMPANY_OWN_FIGURE });
    expect(pays(TERMS)).toEqual({ key: "pays", label: "Cost to you", value: "Free" });
    // A malformed figure that reached the words: "Not stated", and no extra under it.
    expect(pays({ ...TERMS, sitePays: { kind: "per_robot_hour", low: 18, high: 14, setUp: 10_000 } })).toEqual({ key: "pays",
      label: "Cost to you", value: "Not stated" });
  });

  it("states no price of Blueprint's: the words are the company's figure, and the labels name no fee or price", () => {
    for (const line of ["Minimum 80 hours a month", "per robot-hour", "per item", "One-time set-up"]) expect(priceFindings(line)).toEqual([]);
  });
});

describe("the terms as each page draws them", () => {
  it("on the site's card and the drawer: the figure, its extras and the note under them", () => {
    render(<PilotTerms terms={{ ...TERMS, sitePays: TUTOR }} label="North Robotics's terms" layout="grid" />);
    const group = screen.getByRole("group", { name: "North Robotics's terms" });
    expect(group).toHaveTextContent("Cost to you$14 to $18 per robot-hourMinimum 80 hours a monthOne-time set-up: $10,000" + COMPANY_OWN_FIGURE);
    // The figure breaks between amount and unit, the same as a total or a month.
    expect([...group.querySelectorAll(".pilot-figure-part")].map(part => part.textContent)).toEqual(["$14 to $18", "per robot-hour"]);
  });

  it("splits a figure with cents between amount and unit too", () => {
    render(<PilotTerms terms={{ ...TERMS, sitePays: { kind: "per_item", low: 0.05, high: 0.12 } }} label="terms" />);
    const group = screen.getByRole("group", { name: "terms" });
    expect([...group.querySelectorAll(".pilot-figure-part")].map(part => part.textContent)).toEqual(["$0.05 to $0.12", "per item"]);
    expect(group).not.toHaveTextContent("Minimum");
  });

  it("on the company's own page: its figure and extras, as \"Site pays\"", () => {
    render(<PilotTerms terms={{ ...TERMS, sitePays: TUTOR }} reader="company" label="Your terms" />);
    const group = screen.getByRole("group", { name: "Your terms" });
    expect(group).toHaveTextContent("Site pays$14 to $18 per robot-hourMinimum 80 hours a monthOne-time set-up: $10,000");
    expect(group).not.toHaveTextContent(COMPANY_OWN_FIGURE);
  });

  it("on the deployment sheet both sides read, read back from what the server sends", () => {
    const sheet = sanitizePilotSheet({ sentence: "Stack cartons", done: null, requestedAtIso: "2026-12-06T10:00:00.000Z",
      terms: { ...TERMS, sitePays: { kind: "per_item", low: 0.05, high: 0.12, setUp: 10_000 } } })!;
    render(<PilotSheet sheet={sheet} />);
    const group = screen.getByRole("group", { name: /terms/i });
    expect(within(group).getByText("One-time set-up: $10,000")).toBeInTheDocument();
    expect(group).toHaveTextContent("$0.05 to $0.12 per item");
    expect(group).toHaveTextContent(COMPANY_OWN_FIGURE);
  });
});
