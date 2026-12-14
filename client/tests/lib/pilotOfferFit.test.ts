import { describe, expect, it } from "vitest";
import { pilotJobTypeOf, pilotOfferFit, type PilotFitJob } from "@/lib/pilotOfferFit";
import {
  COMPANY_OWN_FIGURE, PILOT_OFFER_STATEMENT, US_STATE_NAMES, pilotProvidesLabel, pilotTermFacts, pilotUnknownLine, sanitizePilotOfferBody,
  sanitizeSitePilotOffers, usStateCodeOf, ANSWER_SPEED_LINES, type PilotOfferBody,
} from "@/lib/pilotOffers";
import { US_STATES } from "../../../server/utils/typedPlaceState";
import { anonymizedOpportunityDraft } from "@/types/taskBrowse";
import { priceFindings } from "../../../scripts/qa/price-statements";

const OFFER: PilotOfferBody = {
  kinds: ["pick_and_place", "palletizing"],
  limits: { maxKg: 25, maxSide: "30_60cm", minHours: "two_shifts", states: ["TX", "OK"] },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space", "power"], earliestStart: "within_month", afterPilot: "per_task" },
};
const facts = (answers: Record<string, string>) => ({ ...answers, updatedAtIso: "2026-11-28T00:00:00.000Z" }) as never;
const JOB: PilotFitJob = { kind: "pick_and_place", taskFamily: "Material handling",
  facts: facts({ weight: "5_15kg", size: "under_30cm", hours: "two_shifts" }), usState: "TX" };
const fit = (job: Partial<PilotFitJob>, offer: PilotOfferBody = OFFER) => pilotOfferFit(offer, { ...JOB, ...job });

describe("whether a job fits a pilot offer on paper", () => {
  it("fits a job whose stated answers all fit, with nothing left open", () => {
    expect(fit({})).toEqual({ fits: true, unknown: [], why: null });
  });

  it.each([
    ["job_type", { kind: "transport" as const, taskFamily: "Other" }],
    ["weight", { facts: facts({ weight: "over_30kg", size: "under_30cm", hours: "two_shifts" }) }],
    ["weight", { facts: facts({ maxLoadedWeightKg: "40", size: "under_30cm", hours: "two_shifts" }) }],
    ["size", { facts: facts({ weight: "under_5kg", size: "over_60cm", hours: "two_shifts" }) }],
    ["hours", { facts: facts({ weight: "under_5kg", size: "under_30cm", hours: "one_shift" }) }],
    ["region", { usState: "CA" }],
  ] as const)("rules an offer out on a stated %s that cannot fit", (why, job) => {
    expect(fit(job)).toMatchObject({ fits: false, why });
  });

  // First-yes design, 2026-12-14: an offer that does not say where it works never rules a job out; the region is unknown.
  it("leaves the region open, never ruled out, for an offer that does not say where it works", () => {
    const unstated: PilotOfferBody = { ...OFFER, limits: { ...OFFER.limits, states: "not_stated" } };
    for (const usState of ["CA", "TX", null]) expect(fit({ usState }, unstated), String(usState)).toEqual({ fits: true, unknown: ["region"], why: null });
    expect(pilotUnknownLine("region", unstated)).toBe("Where it works: Unspecified.");
    // Every US state still never rules a job out.
    expect(fit({ usState: "CA" }, { ...OFFER, limits: { ...OFFER.limits, states: "all_us" } })).toEqual({ fits: true, unknown: [], why: null });
  });

  it.each([
    ["weight", { weight: "unsure", size: "under_30cm", hours: "two_shifts" }],
    ["weight", { size: "under_30cm", hours: "two_shifts" }],
    ["size", { weight: "under_5kg", size: "unsure", hours: "two_shifts" }],
    ["size", { weight: "under_5kg", hours: "two_shifts" }],
    ["hours", { weight: "under_5kg", size: "under_30cm", hours: "unsure" }],
    ["hours", { weight: "under_5kg", size: "under_30cm" }],
  ] as const)("never rules an offer out on %s answered Not sure or not at all: it is shown, flagged", (fact, answers) => {
    expect(fit({ facts: facts(answers) })).toEqual({ fits: true, unknown: [fact], why: null });
  });

  it("keeps a job with no state on record, or no kind yet, and flags it", () => {
    expect(fit({ usState: null })).toEqual({ fits: true, unknown: ["region"], why: null });
    expect(fit({ kind: null, taskFamily: "Quality inspection" })).toEqual({ fits: true, unknown: ["job_type"], why: null });
    expect(fit({ usState: null }, { ...OFFER, limits: { ...OFFER.limits, states: "all_us" } }).unknown).toEqual(["region"]);
  });

  it("flags a weight range only partly under the limit, and rules out only when even its lower end is over", () => {
    expect(fit({ facts: facts({ weight: "15_30kg", size: "under_30cm", hours: "two_shifts" }) }))
      .toEqual({ fits: true, unknown: ["weight"], why: null, weightPartly: true });
    expect(fit({ facts: facts({ weight: "15_30kg", size: "under_30cm", hours: "two_shifts" }) },
      { ...OFFER, limits: { ...OFFER.limits, maxKg: 10 } })).toMatchObject({ fits: false, why: "weight" });
    // A typed heaviest item decides by itself, in kg, whatever unit the site typed it in.
    expect(fit({ facts: facts({ maxLoadedWeightKg: "44lb", size: "under_30cm", hours: "two_shifts" }) }).fits).toBe(true);
    expect(fit({ facts: facts({ maxLoadedWeightKg: "60lb", size: "under_30cm", hours: "two_shifts" }) }).why).toBe("weight");
  });

  it("checks nothing an offer leaves open", () => {
    const open = { ...OFFER, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" as const } };
    expect(fit({ facts: null }, open)).toEqual({ fits: true, unknown: [], why: null });
  });

  it("never reads an estimate from the video for a limit: only what the site said", () => {
    // Estimates live elsewhere on the record; a job's facts carrying anything else are not read.
    const withEstimates = { ...JOB, facts: facts({ size: "under_30cm", hours: "two_shifts" }),
      estimates: { object_mass_kg_low: 90, object_mass_kg_high: 120, object_largest_side_m: 2 } } as unknown as PilotFitJob;
    expect(pilotOfferFit(OFFER, withEstimates)).toEqual({ fits: true, unknown: ["weight"], why: null });
  });

  it("lets Unloading and Cleaning win over the reading's kind, as the visit list does", () => {
    expect(pilotJobTypeOf("palletizing", "Unloading")).toBe("unloading");
    expect(pilotJobTypeOf("pick_and_place", "Cleaning")).toBe("cleaning");
    expect(pilotJobTypeOf("transport", "Material handling")).toBe("transport");
    expect(pilotJobTypeOf(null, "Palletizing")).toBe("palletizing");
    expect(fit({ kind: "palletizing", taskFamily: "Unloading" })).toMatchObject({ fits: false, why: "job_type" });
  });

  // E-4 (owner-approved): a described job about moving things between places is read as transport, so an offer that takes
  // "Moving things between places" fits it, and one that takes only picking and placing does not.
  it("fits a described job read as transport to an offer that takes moving things between places", () => {
    const taskFamily = anonymizedOpportunityDraft("Move totes between the receiving area and the shipping dock.").taskFamily;
    expect(pilotJobTypeOf(null, taskFamily)).toBe("transport");
    const transportOnly: PilotOfferBody = { ...OFFER, kinds: ["unloading", "transport"],
      limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" } };
    expect(fit({ kind: null, taskFamily, facts: null }, transportOnly)).toEqual({ fits: true, unknown: [], why: null });
    expect(fit({ kind: null, taskFamily, facts: null })).toMatchObject({ fits: false, why: "job_type" });
  });
});

describe("the words of a pilot offer", () => {
  it("says each open fact in a few words, with what the company takes", () => {
    expect(pilotUnknownLine("weight", OFFER)).toBe("Weight not given. Takes up to 25 kg.");
    expect(pilotUnknownLine("weight", OFFER, true)).toBe("Your heaviest item may be over its 25 kg limit.");
    expect(pilotUnknownLine("region", OFFER)).toBe("State not on record. Works in Texas and Oklahoma.");
    expect(pilotUnknownLine("weight", { ...OFFER, limits: { ...OFFER.limits, maxKg: null } })).toBeNull();
  });

  it("gives the terms as short labelled values, and says a company's figure is its own and not a quote", () => {
    const value = (facts: ReturnType<typeof pilotTermFacts>, key: string) => facts.find(fact => fact.key === key)!;
    // The site reads "Cost to you"; a free pilot carries no note, because there is no figure to qualify.
    expect(pilotTermFacts(OFFER.terms)).toEqual([
      { key: "weeks", label: "First stage", value: "6 weeks" },
      { key: "pays", label: "Cost to you", value: "Free" },
      { key: "start", label: "Earliest start", value: "Within a month" },
      { key: "after", label: "After that", value: "Per task or item" },
    ]);
    expect(pilotTermFacts({ ...OFFER.terms, weeks: 1 })[0].value).toBe("1 week");
    // A figure is the company's own, said under it wherever the site reads it.
    expect(COMPANY_OWN_FIGURE).toBe("Company's figure, not a quote");
    const once = { ...OFFER.terms, sitePays: { kind: "once" as const, low: 5000, high: 8000 } };
    expect(value(pilotTermFacts(once), "pays")).toEqual({ key: "pays", label: "Cost to you", value: "$5,000 to $8,000 in total", note: COMPANY_OWN_FIGURE });
    const monthly = { ...OFFER.terms, sitePays: { kind: "monthly" as const, low: 900, high: 900 } };
    expect(value(pilotTermFacts(monthly), "pays").value).toBe("$900 a month");
    // The company reads its own terms about the site, with no note that the figure is its own; the sheet keeps the note.
    expect(value(pilotTermFacts(OFFER.terms, "company"), "pays")).toEqual({ key: "pays", label: "Site pays", value: "Nothing" });
    expect(value(pilotTermFacts(monthly, "company"), "pays")).toEqual({ key: "pays", label: "Site pays", value: "$900 a month" });
    expect(value(pilotTermFacts(monthly, "both"), "pays")).toEqual({ key: "pays", label: "Site pays", value: "$900 a month", note: COMPANY_OWN_FIGURE });
    expect([pilotProvidesLabel(), pilotProvidesLabel("company"), pilotProvidesLabel("both")]).toEqual(["You provide", "Site provides", "Site provides"]);
    expect(priceFindings(PILOT_OFFER_STATEMENT)).toEqual([]);
  });

  it("keeps only a well-formed offer, and drops a figure a site could read as a phone number", () => {
    expect(sanitizePilotOfferBody(OFFER)).toEqual(OFFER);
    expect(sanitizePilotOfferBody({ ...OFFER, kinds: [] })).toBeNull();
    expect(sanitizePilotOfferBody({ ...OFFER, terms: { ...OFFER.terms, weeks: 27 } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...OFFER, terms: { ...OFFER.terms, sitePays: { kind: "monthly", low: 4155550.19, high: 4155550.19 } } })).toBeNull();
    expect(sanitizePilotOfferBody({ ...OFFER, limits: { ...OFFER.limits, states: ["ZZ"] } })).toBeNull();
    expect(sanitizeSitePilotOffers({ offers: [{ offerRef: "not-a-ref", company: { name: "North" }, offer: OFFER, unknown: [] }] })?.offers)
      .toEqual([]);
  });

  it("names the same states as the server's list", () => {
    expect(US_STATE_NAMES).toEqual(US_STATES);
    expect(usStateCodeOf("Texas")).toBe("TX");
    expect(usStateCodeOf("tx")).toBe("TX");
    expect(usStateCodeOf("Ontario")).toBeNull();
  });
});

/** Owner, 2026-11-28: "i dont want to say 'pilot'". The pages and emails say "deployment offer"; the code keeps its name. */
describe("the word on the pages", () => {
  it("is never \"pilot\" in any string the offer's words file exports", async () => {
    const words = await import("@/lib/pilotOffers");
    const found: string[] = [];
    const visit = (value: unknown, path: string) => {
      if (typeof value === "string") { if (/pilot/i.test(value)) found.push(`${path}: ${value}`); return; }
      if (Array.isArray(value)) { value.forEach((item, index) => visit(item, `${path}[${index}]`)); return; }
      if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) visit(item, `${path}.${key}`);
    };
    for (const [name, value] of Object.entries(words)) {
      if (typeof value !== "function") { visit(value, name); continue; }
      // Every line-maker, with a date, a reason or nothing: whatever it returns is read on a page.
      for (const arg of ["2026-11-28T10:00:00.000Z", "statement_not_current", undefined]) {
        try { visit((value as (input?: string) => unknown)(arg), `${name}()`); } catch { /* not a line-maker */ }
      }
    }
    for (const reader of ["site", "company", "both"] as const) visit(pilotTermFacts(OFFER.terms, reader), `pilotTermFacts(${reader})`);
    for (const fact of ["job_type", "weight", "size", "hours", "region"] as const) visit(pilotUnknownLine(fact, OFFER), `pilotUnknownLine(${fact})`);
    expect(found).toEqual([]);
  });
});

// Stress test 2026-11-29 (J-17): an introduction is also made when the site asks first, so "already" says introduced,
// never that the site accepted the company.
describe("the company's line when an introduction already stands", () => {
  it("says introduced, on every path", async () => {
    const { PILOT_COMPANY_REFUSAL_SENTENCES, PILOT_SEND_REFUSAL_SENTENCES } = await import("@/lib/pilotOffers");
    expect(PILOT_COMPANY_REFUSAL_SENTENCES.already_introduced).toBe("You and the site already agreed to meet.");
    expect(PILOT_SEND_REFUSAL_SENTENCES.already_introduced).toBe("You and the site already agreed to meet.");
  });
});

/** Owner, 2026-12-07: one speed label on a company's card, from Fullshift's records; a label only, never a figure. */
describe("a company's answer speed label on the site's card", () => {
  const card = (extra: Record<string, unknown>) => ({ offers: [{ offerRef: `p-${"a".repeat(32)}`, company: { name: "North" }, offer: OFFER, unknown: [], ...extra }] });
  it("says the three labels in the repo's words", () => {
    expect(ANSWER_SPEED_LINES).toEqual({ day: "Usually answers within a day", three_days: "Usually answers within 3 days",
      week: "Usually answers within a week" });
    for (const line of Object.values(ANSWER_SPEED_LINES)) expect(priceFindings(line)).toEqual([]);
  });
  it("keeps a known label and drops anything else, so no figure or invented label reaches the card", () => {
    expect(sanitizeSitePilotOffers(card({ answersWithin: "three_days" }))?.offers[0].answersWithin).toBe("three_days");
    for (const bad of ["fast", 3, "24h", null, { days: 1 }]) expect(sanitizeSitePilotOffers(card({ answersWithin: bad }))?.offers[0]).not.toHaveProperty("answersWithin");
    expect(sanitizeSitePilotOffers(card({}))?.offers[0]).not.toHaveProperty("answersWithin");
  });
});
