import { describe, expect, it } from "vitest";
import { jobOffersUrl, sanitizeJobOfferRows, type JobOfferRow } from "@/lib/jobOffers";
import {
  PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5_VERSION,
  PILOT_OFFER_STATEMENT_6_VERSION, PILOT_OFFER_STATEMENT_TEXTS, PILOT_OFFER_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE,
  pilotOfferStatementShowsBeforePosting,
} from "@/lib/pilotOffers";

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
  // Owner, 2026-12-16 ("new one"): only `.6` says, in its own words, that anyone who describes a job of a kind the company
  // takes sees its terms, before or after they post it. `.1` to `.5` say a site whose job fits sees them, so an offer
  // published under one of them stays hidden before posting until its company publishes again under `.6`.
  it("is true for .6 and false for .1 to .5, read from the statement's own words", () => {
    expect([...PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE].filter(version => pilotOfferStatementShowsBeforePosting(version)))
      .toEqual([PILOT_OFFER_STATEMENT_6_VERSION]);
    for (const version of [PILOT_OFFER_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3_VERSION,
      PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5_VERSION]) expect(pilotOfferStatementShowsBeforePosting(version), version).toBe(false);
    expect(pilotOfferStatementShowsBeforePosting(PILOT_OFFER_STATEMENT_6_VERSION)).toBe(true);
    expect(PILOT_OFFER_STATEMENT_TEXTS[PILOT_OFFER_STATEMENT_6_VERSION]).toMatch(/\bdescribes a job\b/);
  });

  it("is false for anything not in force, even a name that looks like .6", () => {
    for (const value of [undefined, null, "", "2099-01-01.v9", 6, "deployment-offer-2026-12-16.7", "deployment-offer-2099-01-01.6"])
      expect(pilotOfferStatementShowsBeforePosting(value)).toBe(false);
  });
});
