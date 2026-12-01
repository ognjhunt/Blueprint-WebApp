import { describe, expect, it } from "vitest";
import {
  PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_VERSION, pilotOfferStatementLists,
  pilotOfferStatementNamesIcon,
} from "@/lib/pilotOffers";
import {
  acceptedOwnSiteUrl, onBlueprintLines, profileTextProblem, sanitizeCompanyList, sanitizeCompanyProfile, sanitizePastWork, statesShort,
} from "@/lib/companyProfiles";

const ID = { company: "North Robotics", person: "Jo Smith", email: "jo@north.example" };

describe("the offer statements (spec 10)", () => {
  // `.3` (owner, 2026-12-01) is `.2` in "meet" words: the form records it from now on, and it lists the company as `.2` does.
  it("keeps .1 and .2, adds .3 as the one the form records, and all name the icon; only .2 and .3 list the company", () => {
    expect(PILOT_OFFER_CURRENT_STATEMENT_VERSION).toBe(PILOT_OFFER_STATEMENT_3_VERSION);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_2_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_3_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_VERSION)).toBe(false);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_2_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_3_VERSION)).toBe(true);
    expect(pilotOfferStatementLists("deployment-offer-2026-11-28.3")).toBe(false);
  });
});

describe("a company's own words", () => {
  it.each([
    ["Palletized cartons at a beverage plant, two shifts.", null],
    ["Machine tending for a CNC shop in Ohio", null],
    ["North Robotics unloaded trailers at a parcel hub.", null],
    ["Mixed-SKU picking in a 3PL warehouse", null],
    ["Call 415 555 0199 for references", "contact"],
    ["See north.example/work", "contact"],
    ["Ask Jo about this one", "contact"],
    ["Unloaded trailers at 12 Main Street", "contact"],
    ["Palletizing for Acme Foods", "name"],
  ])("a past-work line %j reads as %s", (line, problem) => {
    expect(profileTextProblem(line, ID, { names: true })).toBe(problem);
  });

  it("lets a robot model be a brand's name, never a contact detail", () => {
    expect(profileTextProblem("Stretch by Boston Dynamics", ID, { names: false })).toBeNull();
    expect(profileTextProblem("jo@north.example", ID, { names: false })).toBe("contact");
  });

  it("takes a past-work link only as https on the company's own website, without credentials", () => {
    expect(acceptedOwnSiteUrl("https://www.north.example/work", "https://north.example")).toBe("https://www.north.example/work");
    expect(acceptedOwnSiteUrl("http://north.example/work", "https://north.example")).toBeNull();
    expect(acceptedOwnSiteUrl("https://calendly.com/north", "https://north.example")).toBeNull();
    expect(acceptedOwnSiteUrl("https://a:b@north.example/", "https://north.example")).toBeNull();
    expect(acceptedOwnSiteUrl("https://north.example.evil.example/", "https://north.example")).toBeNull();
    expect(acceptedOwnSiteUrl("https://north.example/", null)).toBeNull();
  });

  it("keeps at most six well-formed past jobs, none from the future", () => {
    const entry = { kind: "palletizing", robot: "arm", year: 2024, line: "A line.", url: null };
    expect(sanitizePastWork(Array.from({ length: 8 }, () => entry))).toHaveLength(6);
    expect(sanitizePastWork([{ ...entry, year: 3000 }, { ...entry, robot: "drone" }, { ...entry, line: " " }])).toEqual([]);
  });
});

describe("what the pages show", () => {
  it("says On Blueprint only for numbers of one or more", () => {
    expect(onBlueprintLines({ introductions: 0, visits: 0, deployments: 0 })).toEqual([]);
    expect(onBlueprintLines({ introductions: 2, visits: 0, deployments: 1 })).toEqual(["Agreed to meet sites on 2 jobs", "1 deployment agreed"]);
  });

  it("drops anything a page should not read", () => {
    expect(sanitizeCompanyProfile({ name: "N", website: "javascript:alert(1)", listed: false, markUrl: "https://north.example/i.png" }))
      .toEqual({ name: "N", website: null, domainChecked: false, listed: false });
    expect(sanitizeCompanyList({ companies: [{ slug: "a".repeat(64), name: "N", kinds: [], robots: [], states: "all_us" }] })?.companies).toEqual([]);
    expect(statesShort(["OH", "MI", "IN", "PA"])).toBe("Ohio, Michigan +2");
    expect(statesShort("all_us")).toBe("Every US state");
  });
});
