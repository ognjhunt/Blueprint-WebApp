import { describe, expect, it } from "vitest";
import { jobOffersUrl, sanitizeJobOfferRows, type JobOfferRow } from "@/lib/jobOffers";
import { PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE, pilotOfferStatementShowsBeforePosting } from "@/lib/pilotOffers";

const ROW: JobOfferRow = {
  slug: `c-${"a".repeat(20)}`, name: "North Robotics", markUrl: `/api/public/companies/c-${"a".repeat(20)}/mark?v=${"b".repeat(64)}`,
  robots: ["arm", "mobile_arm"],
  offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
    terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space"], earliestStart: "within_month",
      afterPilot: "per_task" } },
  pastWorkOfKind: 2,
};

describe("sanitizeJobOfferRows", () => {
  it("keeps a well-formed row, from the response or a bare list", () => {
    expect(sanitizeJobOfferRows({ companies: [ROW] })).toEqual([ROW]);
    expect(sanitizeJobOfferRows([ROW])).toEqual([ROW]);
  });

  it("drops every malformed row and keeps the rest", () => {
    const bad: unknown[] = [
      null, "row", [ROW],
      { ...ROW, slug: "north-robotics" },
      { ...ROW, slug: "a".repeat(64) },
      { ...ROW, name: "  " },
      { ...ROW, robots: ["arm", "spaceship"] },
      { ...ROW, robots: "arm" },
      { ...ROW, offer: { kinds: ["palletizing"] } },
      { ...ROW, offer: null },
      { ...ROW, pastWorkOfKind: -1 },
      { ...ROW, pastWorkOfKind: 1.5 },
      { ...ROW, pastWorkOfKind: "3" },
      { ...ROW, pastWorkOfKind: undefined },
    ];
    expect(sanitizeJobOfferRows({ companies: [...bad, ROW] })).toEqual([ROW]);
  });

  it("leaves out an icon address that is not one of ours, and takes nothing it does not know", () => {
    const [row] = sanitizeJobOfferRows([{ ...ROW, markUrl: "https://evil.example/x.png", email: "a@b.example", bookingUrl: "https://x", pastWorkConfirmed: 3 }]);
    expect(row).not.toHaveProperty("markUrl");
    expect(row).not.toHaveProperty("email");
    expect(row).not.toHaveProperty("bookingUrl");
    expect(row).not.toHaveProperty("pastWorkConfirmed");
  });

  it("reads nothing from a body that is not a list", () => {
    for (const value of [undefined, null, 3, "x", {}, { companies: "x" }]) expect(sanitizeJobOfferRows(value)).toEqual([]);
  });
});

describe("jobOffersUrl", () => {
  it("asks for one kind", () => {
    expect(jobOffersUrl("machine_tending")).toBe("/api/public/job-offers?kind=machine_tending");
  });
});

describe("pilotOfferStatementShowsBeforePosting", () => {
  // Fail closed (2026-12-16): no statement in force says a person who describes a job sees the terms before posting.
  it("is false for every statement version in force today, and for anything else", () => {
    expect(PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE.length).toBeGreaterThan(0);
    for (const version of PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE) expect(pilotOfferStatementShowsBeforePosting(version), version).toBe(false);
    for (const value of [undefined, null, "", "2099-01-01.v9", 6]) expect(pilotOfferStatementShowsBeforePosting(value)).toBe(false);
  });
});
