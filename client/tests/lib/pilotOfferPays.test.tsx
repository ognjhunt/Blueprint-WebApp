/**
 * What the site pays (an option for the owner, 2026-12-06): nothing, one total, a month or per item, with a one-time set-up
 * amount beside any of them; or each robot's own rates (`by_robot`, "we dont need to reinvent the wheel here - just copy the
 * ui/ux of how robowork does it"): an hour, a day, a week, a month, a minimum booking in days and how the robot works,
 * read from the offer's robots (`terms.fleet`). An offer saved before reads and hashes exactly as it did.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PilotTerms } from "@/components/site/PilotTerms";
import { PilotSheet } from "@/components/site/PilotSheet";
import {
  COMPANY_OWN_FIGURE, FLEET_MAX, PAYS_BY_ROBOT, fleetLines, fleetRatesInWords, isPilotSitePays, pilotTermFacts, sanitizeFleet,
  sanitizePilotOfferBody, sanitizePilotSheet, sitePaysInWords, pilotUnknownLine, sitePaysMoreLines, type FleetRobot, type PilotOfferTerms, type PilotSitePays,
} from "@/lib/pilotOffers";
import { priceFindings } from "../../../scripts/qa/price-statements";

const TERMS: PilotOfferTerms = { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month",
  afterPilot: "per_hour" };
const body = (sitePays: unknown, fleet?: unknown) => ({ kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { ...TERMS, sitePays, ...(fleet === undefined ? {} : { fleet }) } });
const pays = (terms: PilotOfferTerms, reader: "site" | "company" | "both" = "site") =>
  pilotTermFacts(terms, reader).find(fact => fact.key === "pays")!;
// One robot picked from the suggestions, one typed with its own maker and kind.
const DIGIT: FleetRobot = { name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120, week: 700, month: 2_500 }, minDays: 5,
  runs: ["operator", "remote_help"] };
const CART: FleetRobot = { name: "Tote runner", maker: "Our own build", kind: "mobile_arm", rates: { hour: 18.5 }, runs: ["on_its_own"] };
const BY_ROBOT: PilotOfferTerms = { ...TERMS, sitePays: { kind: "by_robot" }, fleet: [DIGIT, CART] };

describe("screening what the site pays", () => {
  it("takes per item ranges with cents, the robots' rates, and a set-up amount beside any way but nothing", () => {
    for (const good of [{ kind: "per_item", low: 0.05, high: 0.12 }, { kind: "per_item", low: 0.01, high: 10_000 },
      { kind: "monthly", low: 2_500, high: 2_500, setUp: 15_000 }, { kind: "once", low: 5_000, high: 8_000, setUp: 0.5 },
      { kind: "per_item", low: 0.3, high: 0.3, setUp: 10_000_000 }, { kind: "by_robot" }, { kind: "by_robot", setUp: 10_000 }])
      expect(isPilotSitePays(good), JSON.stringify(good)).toBe(true);
  });

  it("refuses an unknown way, a range out of bounds or upside down, and a set-up out of bounds", () => {
    for (const bad of [{ kind: "per_hour", low: 14, high: 18 }, { kind: "per_robot_hour", low: 14, high: 18 },
      { kind: "per_item", low: 0.001, high: 0.12 }, { kind: "per_item", low: 0.05, high: 10_001 }, { kind: "per_item", low: 0.12, high: 0.05 },
      { kind: "once", low: 5_000, high: 8_000, setUp: 0 }, { kind: "once", low: 5_000, high: 8_000, setUp: 10_000_001 },
      { kind: "once", low: 5_000, high: 8_000, setUp: 4_155_501.99 }, { kind: "by_robot", setUp: "10000" }, { kind: "by_robot", setUp: -1 }])
      expect(isPilotSitePays(bad), JSON.stringify(bad)).toBe(false);
  });

  it("keeps a set-up only when it is set, and drops any other key, so an offer saved before keeps its exact shape", () => {
    expect(sanitizePilotOfferBody(body({ kind: "once", low: 5_000, high: 8_000 }))!.terms.sitePays).toEqual({ kind: "once", low: 5_000, high: 8_000 });
    expect(Object.keys(sanitizePilotOfferBody(body({ kind: "monthly", low: 900, high: 900, note: "x" }))!.terms.sitePays))
      .toEqual(["kind", "low", "high"]);
    expect(JSON.stringify(sanitizePilotOfferBody(body({ kind: "per_item", low: 0.05, high: 0.12, setUp: 10_000 }))!.terms.sitePays))
      .toBe('{"kind":"per_item","low":0.05,"high":0.12,"setUp":10000}');
    expect(sanitizePilotOfferBody(body({ kind: "nothing" }))!.terms.sitePays).toEqual({ kind: "nothing" });
    expect("fleet" in sanitizePilotOfferBody(body({ kind: "nothing" }))!.terms).toBe(false);
  });
});

describe("screening the offer's robots", () => {
  it("takes up to five robots, each in one key order, with rates only when they are the price", () => {
    const read = sanitizePilotOfferBody(body({ kind: "by_robot" }, [{ runs: ["remote_help", "operator"], minDays: 5, rates: { month: 2_500, day: 120, week: 700 },
      kind: "humanoid", maker: "Agility Robotics", name: "Digit" }, CART]))!;
    expect(JSON.stringify(read.terms.fleet![0])).toBe(JSON.stringify(DIGIT));
    expect(read.terms.sitePays).toEqual({ kind: "by_robot" });
    // Without rates: names, kinds and how each works, under any way of charging.
    expect(sanitizePilotOfferBody(body({ kind: "monthly", low: 900, high: 900 }, [{ kind: "arm" }, { name: "Digit", kind: "humanoid", runs: ["operator"] }]))!
      .terms.fleet).toEqual([{ kind: "arm" }, { name: "Digit", kind: "humanoid", runs: ["operator"] }]);
    expect(sanitizeFleet(Array.from({ length: FLEET_MAX }, () => ({ kind: "arm" })), false)).toHaveLength(FLEET_MAX);
  });

  it("refuses robots that are not well formed, rates beside another way, and the robots' rates with no robot that has one", () => {
    const refused = [
      body({ kind: "by_robot" }), body({ kind: "by_robot" }, []), body({ kind: "by_robot" }, [{ kind: "arm" }]),
      body({ kind: "once", low: 5_000, high: 8_000 }, [{ ...CART }]),
      body({ kind: "nothing" }, [{ kind: "arm", minDays: 5 }]),
      body({ kind: "by_robot" }, Array.from({ length: FLEET_MAX + 1 }, () => CART)),
      body({ kind: "by_robot" }, [{ ...CART, kind: "drone" }]), body({ kind: "by_robot" }, [{ ...CART, name: "" }]),
      body({ kind: "by_robot" }, [{ ...CART, name: "x".repeat(41) }]), body({ kind: "by_robot" }, [{ ...CART, name: "<b>Arm</b>" }]),
      body({ kind: "by_robot" }, [{ ...CART, name: " Spaced " }]), body({ kind: "by_robot" }, [{ ...CART, rates: {} }]),
      body({ kind: "by_robot" }, [{ ...CART, rates: { hour: 10_000.01 } }]), body({ kind: "by_robot" }, [{ ...CART, rates: { day: 0 } }]),
      body({ kind: "by_robot" }, [{ ...CART, rates: { week: 1_000_000.01 } }]), body({ kind: "by_robot" }, [{ ...CART, rates: { hour: 1.005 } }]),
      body({ kind: "by_robot" }, [{ ...CART, rates: { year: 10 } }]), body({ kind: "by_robot" }, [{ ...CART, minDays: 0 }]),
      body({ kind: "by_robot" }, [{ ...CART, minDays: 366 }]), body({ kind: "by_robot" }, [{ ...CART, minDays: 2.5 }]),
      body({ kind: "by_robot" }, [{ ...CART, runs: [] }]), body({ kind: "by_robot" }, [{ ...CART, runs: ["operator", "operator"] }]),
      body({ kind: "by_robot" }, [{ ...CART, runs: ["teleport"] }]), body({ kind: "by_robot" }, [{ ...CART, price: 5 }]),
    ];
    for (const offer of refused) expect(sanitizePilotOfferBody(offer), JSON.stringify(offer.terms)).toBeNull();
  });
});

describe("the words of what the site pays", () => {
  it("says each way in plain words, in the existing money format", () => {
    expect(sitePaysInWords({ kind: "per_item", low: 0.05, high: 0.12 })).toBe("$0.05 to $0.12 per item");
    expect(sitePaysInWords({ kind: "per_item", low: 1, high: 1.5 })).toBe("$1.00 to $1.50 per item");
    expect(sitePaysMoreLines({ kind: "monthly", low: 2_500, high: 2_500, setUp: 2_500.5 })).toEqual(["One-time set-up: $2,500.50"]);
    expect(sitePaysInWords({ kind: "once", low: 5_000, high: 8_000 })).toBe("$5,000 to $8,000 in total");
    expect(sitePaysInWords({ kind: "monthly", low: 900, high: 900 })).toBe("$900 a month");
    expect(sitePaysInWords({ kind: "nothing" })).toBeNull();
    expect(sitePaysInWords({ kind: "by_robot" })).toBeNull();
    expect(sitePaysInWords({ kind: "per_item", low: 0.12, high: 0.05 } as PilotSitePays)).toBeNull();
    expect(fleetRatesInWords(DIGIT.rates)).toBe("$120 a day · $700 a week · $2,500 a month");
    expect(fleetRatesInWords(CART.rates)).toBe("$18.50 an hour");
  });

  it("gives each robot its name, what it is, its rates, its minimum and how it works", () => {
    expect(fleetLines(BY_ROBOT)).toEqual([
      { title: "Digit", detail: "Agility Robotics · Humanoid", rates: "$120 a day · $700 a week · $2,500 a month", minimum: "Minimum 5 days",
        runs: ["With an operator on site", "Remote help when stuck"] },
      { title: "Tote runner", detail: "Our own build · Arm on a mobile base", rates: "$18.50 an hour", minimum: null, runs: ["On its own"] },
    ]);
    // A robot with no name is its kind; under another way of charging no robot shows a rate.
    expect(fleetLines({ ...TERMS, fleet: [{ kind: "arm" }] })).toEqual([{ title: "Fixed robot arm", detail: null, rates: null, minimum: null, runs: [] }]);
    expect(fleetLines({ ...BY_ROBOT, sitePays: { kind: "monthly", low: 900, high: 900 } }).map(line => [line.rates, line.minimum])).toEqual([[null, null], [null, null]]);
  });

  it("gives the set-up under the figure for every reader, the note that it is the company's own wherever a site reads it", () => {
    const terms = { ...TERMS, sitePays: { kind: "per_item", low: 0.05, high: 0.12, setUp: 10_000 } as PilotSitePays };
    expect(pays(terms)).toEqual({ key: "pays", label: "Cost to you", value: "$0.05 to $0.12 per item",
      more: ["One-time set-up: $10,000"], note: COMPANY_OWN_FIGURE });
    expect(pays(terms, "company")).toEqual({ key: "pays", label: "Site pays", value: "$0.05 to $0.12 per item", more: ["One-time set-up: $10,000"] });
    // The robots' rates: "Rates per robot", the note once, under the robots themselves.
    expect(pays(BY_ROBOT)).toEqual({ key: "pays", label: "Cost to you", value: PAYS_BY_ROBOT });
    expect(pays({ ...BY_ROBOT, sitePays: { kind: "by_robot", setUp: 10_000 } })).toEqual({ key: "pays", label: "Cost to you", value: PAYS_BY_ROBOT,
      more: ["One-time set-up: $10,000"] });
    // An offer saved before: exactly the fact it was.
    expect(pays({ ...TERMS, sitePays: { kind: "once", low: 5_000, high: 8_000 } })).toEqual({ key: "pays", label: "Cost to you",
      value: "$5,000 to $8,000 in total", note: COMPANY_OWN_FIGURE });
    expect(pays(TERMS)).toEqual({ key: "pays", label: "Cost to you", value: "Free" });
    // A figure that cannot be read is never shown as one, and never as Free (first-yes design, 2026-12-14).
    expect(pays({ ...TERMS, sitePays: { kind: "per_item", low: 0.12, high: 0.05, setUp: 10_000 } })).toEqual({ key: "pays",
      label: "Cost to you", value: "Determined after reviewing the job" });
  });

  it("states no price of Blueprint's: the words are the company's figure, and the labels name no fee or price", () => {
    for (const line of ["per item", "One-time set-up", PAYS_BY_ROBOT, "Minimum 5 days", "With an operator on site", "On its own",
      "Remote help when stuck", "Operated remotely", "an hour", "a day", "a week", "a month"]) expect(priceFindings(line)).toEqual([]);
  });
});

describe("the terms as each page draws them", () => {
  it("on the site's card and the drawer: each robot, its rates on one line, its minimum, how it works, and the note once", () => {
    render(<PilotTerms terms={BY_ROBOT} label="North Robotics's terms" layout="grid" />);
    const group = screen.getByRole("group", { name: "North Robotics's terms" });
    expect(group).toHaveTextContent("Cost to you" + PAYS_BY_ROBOT);
    const robots = within(group).getByRole("list", { name: "Robots" });
    const [digit, cart] = within(robots).getAllByRole("listitem").filter(item => item.parentElement === robots);
    expect(digit).toHaveTextContent("DigitAgility Robotics · Humanoid$120 a day · $700 a week · $2,500 a monthMinimum 5 days"
      + "With an operator on siteRemote help when stuck");
    expect(cart).toHaveTextContent("Tote runnerOur own build · Arm on a mobile base$18.50 an hourOn its own");
    expect(within(group).getAllByText(COMPANY_OWN_FIGURE)).toHaveLength(1);
  });

  it("splits a figure with cents between amount and unit too", () => {
    render(<PilotTerms terms={{ ...TERMS, sitePays: { kind: "per_item", low: 0.05, high: 0.12 } }} label="terms" />);
    const group = screen.getByRole("group", { name: "terms" });
    expect([...group.querySelectorAll(".pilot-figure-part")].map(part => part.textContent)).toEqual(["$0.05 to $0.12", "per item"]);
    expect(within(group).queryByRole("list", { name: "Robots" })).toBeNull();
  });

  it("under another way of charging: the robots with how they work, no rate and no minimum", () => {
    render(<PilotTerms terms={{ ...BY_ROBOT, sitePays: { kind: "monthly", low: 900, high: 900 } }} label="terms" layout="grid" />);
    const robots = screen.getByRole("list", { name: "Robots" });
    expect(robots).toHaveTextContent("Digit");
    expect(robots).not.toHaveTextContent("$");
    expect(robots).not.toHaveTextContent("Minimum");
    expect(screen.getAllByText(COMPANY_OWN_FIGURE)).toHaveLength(1);
  });

  it("on the company's own page: \"Your robots\", with no note that the figures are its own", () => {
    render(<PilotTerms terms={BY_ROBOT} reader="company" label="Your terms" />);
    const group = screen.getByRole("group", { name: "Your terms" });
    expect(group).toHaveTextContent("Site pays" + PAYS_BY_ROBOT);
    expect(within(group).getByRole("list", { name: "Your robots" })).toHaveTextContent("$120 a day · $700 a week · $2,500 a month");
    expect(group).not.toHaveTextContent(COMPANY_OWN_FIGURE);
  });

  it("on the deployment sheet both sides read, read back from what the server sends", () => {
    const sheet = sanitizePilotSheet({ sentence: "Stack cartons", done: null, requestedAtIso: "2026-12-06T10:00:00.000Z",
      terms: { ...BY_ROBOT, sitePays: { kind: "by_robot", setUp: 10_000 } } })!;
    render(<PilotSheet sheet={sheet} />);
    const group = screen.getByRole("group", { name: /terms/i });
    expect(within(group).getByText("One-time set-up: $10,000")).toBeInTheDocument();
    expect(group).toHaveTextContent("$120 a day · $700 a week · $2,500 a month");
    expect(group).toHaveTextContent(COMPANY_OWN_FIGURE);
  });
});

describe("an offer's unstated terms (first-yes design, 2026-12-14)", () => {
  const UNSTATED: PilotOfferTerms = { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" };
  const unstated = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "not_stated" }, terms: UNSTATED };

  it("reads each unstated term in its own words, to a site and to the company, and never as Free", () => {
    for (const reader of ["site", "company", "both"] as const) {
      const facts = Object.fromEntries(pilotTermFacts(UNSTATED, reader).map(fact => [fact.key, fact.value]));
      expect(facts, reader).toEqual({ weeks: "To be discussed", pays: "Determined after reviewing the job", start: "To be confirmed",
        after: "Not decided yet" });
      expect(pilotTermFacts(UNSTATED, reader).find(fact => fact.key === "pays"), reader).not.toHaveProperty("note");
    }
    expect(pilotUnknownLine("region", sanitizePilotOfferBody(unstated)!)).toBe("Where it works: Unspecified.");
    // Only the company's own Nothing is Free.
    expect(pays({ ...UNSTATED, sitePays: { kind: "nothing" } }).value).toBe("Free");
    expect(pays({ ...UNSTATED, sitePays: { kind: "nothing" } }, "company").value).toBe("Nothing");
  });

  it("stores not stated as its own values, leaving out weeks and the earliest start, in one key order", () => {
    const read = sanitizePilotOfferBody(unstated)!;
    expect(JSON.stringify(read)).toBe('{"kinds":["palletizing"],"limits":{"maxKg":null,"maxSide":null,"minHours":null,"states":"not_stated"},'
      + '"terms":{"sitePays":{"kind":"after_review"},"siteProvides":[],"afterPilot":"undecided"}}');
    // Each stated on its own keeps its old place.
    expect(Object.keys(sanitizePilotOfferBody({ ...unstated, terms: { ...UNSTATED, earliestStart: "within_month" } })!.terms))
      .toEqual(["sitePays", "siteProvides", "earliestStart", "afterPilot"]);
    expect(Object.keys(sanitizePilotOfferBody({ ...unstated, terms: { afterPilot: "undecided", earliestStart: "within_month", siteProvides: [],
      sitePays: { kind: "after_review" }, weeks: 4 } })!.terms)).toEqual(["weeks", "sitePays", "siteProvides", "earliestStart", "afterPilot"]);
    // Not stated takes nothing beside it, and weeks out of range or an unknown start are still refused.
    for (const bad of [{ kind: "after_review", setUp: 100 }, { kind: "after_review", low: 1, high: 2 }])
      expect(isPilotSitePays(bad), JSON.stringify(bad)).toBe(false);
    expect(sanitizePilotOfferBody({ ...unstated, terms: { ...UNSTATED, weeks: 0 } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...unstated, terms: { ...UNSTATED, weeks: null } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...unstated, terms: { ...UNSTATED, earliestStart: "someday" } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...unstated, limits: { ...unstated.limits, states: "somewhere" } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...unstated, limits: { ...unstated.limits, states: [] } })).toBeNull();
  });
});
