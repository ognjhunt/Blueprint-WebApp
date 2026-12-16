import { describe, expect, it } from "vitest";
import {
  PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_4,
  PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5, PILOT_OFFER_STATEMENT_5_VERSION, PILOT_OFFER_STATEMENT_6, PILOT_OFFER_STATEMENT_6_VERSION, PILOT_OFFER_STATEMENT_VERSION, pilotOfferStatementLists, pilotOfferStatementNamesIcon,
} from "@/lib/pilotOffers";
import {
  acceptedOwnSiteUrl, onBlueprintLines, profileTextProblem, sanitizeCompanyList, sanitizeCompanyProfile, sanitizePastWork, statesShort,
} from "@/lib/companyProfiles";

const ID = { company: "North Robotics", person: "Jo Smith", email: "jo@north.example" };

describe("the offer statements (spec 10)", () => {
  // `.3` (owner, 2026-12-01) is `.2` in "meet" words, and it lists the company as `.2` does. `.4` (owner, 2026-12-01, "i
  // approve") is the shorter one the form records from now on: it names what the company page shows, as `.3` does, so it
  // lists the company and names its icon in its own words.
  // `.6` (owner, 2026-12-16, "new one") is `.5` but for its second sentence, and lists the company and names its icon as `.5`
  // does.
  it("keeps .1 to .5, adds .6 as the one the form records, and all name the icon; .2 to .6 list the company", () => {
    expect(PILOT_OFFER_CURRENT_STATEMENT_VERSION).toBe(PILOT_OFFER_STATEMENT_6_VERSION);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_2_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_3_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_4_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_5_VERSION)).toBe(true);
    expect(pilotOfferStatementNamesIcon(PILOT_OFFER_STATEMENT_6_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_VERSION)).toBe(false);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_2_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_3_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_4_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_5_VERSION)).toBe(true);
    expect(pilotOfferStatementLists(PILOT_OFFER_STATEMENT_6_VERSION)).toBe(true);
    expect(pilotOfferStatementLists("deployment-offer-2026-11-28.3")).toBe(false);
    // `.4` says what anyone sees on the company page, each thing the page shows: the name, the website and its icon, the
    // jobs, the places, the robots and the past work.
    expect(PILOT_OFFER_STATEMENT_6).toMatch(/^Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work\. /);
    expect(PILOT_OFFER_STATEMENT_5).toMatch(/^Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work\. /);
    expect(PILOT_OFFER_STATEMENT_4).toMatch(/^Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work\. /);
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

  // Up to 20 (owner, 2026-12-16: past deployments done outside Fullshift).
  it("keeps at most twenty well-formed past jobs, none from the future", () => {
    const entry = { kind: "palletizing", robot: "arm", year: 2024, line: "A line.", url: null };
    expect(sanitizePastWork(Array.from({ length: 22 }, () => entry))).toHaveLength(20);
    expect(sanitizePastWork([{ ...entry, year: 3000 }, { ...entry, robot: "drone" }, { ...entry, line: " " }])).toEqual([]);
  });

  it("keeps how long it ran and still running only when set and well-formed (owner, 2026-12-16)", () => {
    const entry = { kind: "palletizing", robot: "arm", year: 2024, line: "A line.", url: null };
    expect(sanitizePastWork([entry])[0]).toEqual(entry);
    expect(sanitizePastWork([{ ...entry, months: 14, running: true }])[0]).toEqual({ ...entry, months: 14, running: true });
    for (const odd of [{ months: 0 }, { months: 601 }, { months: 2.5 }, { months: "3" }, { running: false }, { running: "yes" }])
      expect(sanitizePastWork([{ ...entry, ...odd }])[0]).toEqual(entry);
  });
});

describe("what the pages show", () => {
  it("says On Fullshift only for numbers of one or more", () => {
    expect(onBlueprintLines({ introductions: 0, visits: 0, deployments: 0 })).toEqual([]);
    expect(onBlueprintLines({ introductions: 2, visits: 0, deployments: 1 })).toEqual(["Agreed to meet sites on 2 jobs", "1 deployment agreed"]);
  });

  it("drops anything a page should not read", () => {
    expect(sanitizeCompanyProfile({ name: "N", website: "javascript:alert(1)", listed: false, markUrl: "https://north.example/i.png" }))
      .toEqual({ name: "N", website: null, domainChecked: false, listed: false, standsBehind: {} });
    expect(sanitizeCompanyList({ companies: [{ slug: "a".repeat(64), name: "N", kinds: [], robots: [], states: "all_us" }] })?.companies).toEqual([]);
    expect(statesShort(["OH", "MI", "IN", "PA"])).toBe("Ohio, Michigan +2");
    expect(statesShort("all_us")).toBe("Every US state");
    // An offer that does not say where it works (first-yes design, 2026-12-14): "Unspecified", never every US state.
    expect(statesShort("not_stated")).toBe("Unspecified");
    expect(sanitizeCompanyProfile({ name: "N", listed: true, states: "not_stated" })?.states).toBe("not_stated");
    expect(sanitizeCompanyList({ companies: [{ slug: `c-${"a".repeat(20)}`, name: "N", kinds: [], robots: [], states: "not_stated" }] })
      ?.companies[0].states).toBe("not_stated");
  });

  // Never a zero that was not counted (spec 2026-12-09): a missing or malformed "On Fullshift" is left out, not read as zeros.
  it("leaves out \"On Fullshift\" unless all three counts are whole numbers of zero or more", () => {
    const listed = { name: "N", listed: true };
    for (const onBlueprint of [undefined, "3", { introductions: 1, visits: -1, deployments: 0 }, { introductions: 1, visits: "2", deployments: 0 },
      { introductions: 1.5, visits: 0, deployments: 0 }, { introductions: 1, visits: 0 }]) {
      expect(sanitizeCompanyProfile({ ...listed, ...(onBlueprint === undefined ? {} : { onBlueprint }) }), JSON.stringify(onBlueprint))
        .not.toHaveProperty("onBlueprint");
    }
    // Counted zeros stay zeros.
    expect(sanitizeCompanyProfile({ ...listed, onBlueprint: { introductions: 0, visits: 0, deployments: 0 } })?.onBlueprint)
      .toEqual({ introductions: 0, visits: 0, deployments: 0 });
  });
});
