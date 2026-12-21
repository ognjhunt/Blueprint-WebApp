import { describe, expect, it } from "vitest";
import { HOURS_PER_WEEK_TOP, jobMatchesPreferences, jobPreferencesInputSchema, jobPreferencesStated, savedJobPreferences,
  type JobPreferencesInput, type PreferenceJob } from "@/lib/jobPreferences";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";
import { JOB_FACT_CHOICES } from "@/lib/jobFacts";

const facts = (answers: Record<string, string>) => ({ ...answers, updatedAtIso: "2026-12-14T00:00:00.000Z" }) as never;
/** A palletizing job in Texas, 12 kg items, 20 to 40 hours a week, wanted as soon as possible. */
const JOB: PreferenceJob = { kind: "palletizing", taskFamily: "Material handling",
  facts: facts({ maxLoadedWeightKg: "12", timing: "asap" }), usState: "TX", hoursPerWeek: "20_to_40" };
const matches = (preferences: JobPreferencesInput | null, job: Partial<PreferenceJob> = {}) =>
  jobMatchesPreferences(preferences, { ...JOB, ...job });

describe("whether a job matches a company's job preferences", () => {
  it("matches every job when no preference is saved or none is stated", () => {
    expect(matches(null)).toBe(true);
    expect(matches({})).toBe(true);
  });

  it("matches a job every stated preference allows", () => {
    expect(matches({ kinds: ["palletizing"], states: ["TX"], minHoursPerWeek: 40, maxKg: 20, earliestStart: "within_month" })).toBe(true);
  });

  describe("jobs you take (the offer's rule)", () => {
    it("rules out a job of another stated kind", () => expect(matches({ kinds: ["cleaning"] })).toBe(false));
    it("keeps a job whose kind nothing says", () => expect(matches({ kinds: ["cleaning"] }, { kind: null, taskFamily: "" })).toBe(true));
    it("reads the kind as the offer reads it (a keyword type wins)", () =>
      expect(matches({ kinds: ["unloading"] }, { kind: "palletizing", taskFamily: "Unloading" })).toBe(true));
  });

  describe("where you deploy (the offer's rule)", () => {
    it("rules out a job in a state not listed", () => expect(matches({ states: ["CA", "NV"] })).toBe(false));
    it("never rules out with all U.S. states", () => expect(matches({ states: "all_us" }, { usState: "CA" })).toBe(true));
    it("keeps a job with no state on record", () => expect(matches({ states: ["CA"] }, { usState: null })).toBe(true));
  });

  describe("item limits (the offer's rule)", () => {
    it("rules out a typed weight over the limit", () => expect(matches({ maxKg: 10 })).toBe(false));
    it("rules out a weight range whose lower end is over the limit", () =>
      expect(matches({ maxKg: 10 }, { facts: facts({ weight: "over_30kg" }) })).toBe(false));
    it("still rules out a weight just over a limit in kilograms", () => {
      expect(matches({ maxKg: 30 }, { facts: facts({ maxLoadedWeightKg: "31" }) })).toBe(false);
      expect(matches({ maxKg: 30 }, { facts: facts({ maxLoadedWeightKg: "30.01" }) })).toBe(false);
      expect(matches({ maxKg: 18.14 }, { facts: facts({ maxLoadedWeightKg: "40lb" }) })).toBe(true);
    });
    it("keeps a range only partly over the limit", () =>
      expect(matches({ maxKg: 10 }, { facts: facts({ weight: "5_15kg" }) })).toBe(true));
    it.each([["no answer", facts({})], ["not sure", facts({ weight: "unsure" })], ["no answers at all", null]])(
      "keeps a job with %s on weight", (_label, answers) => expect(matches({ maxKg: 1 }, { facts: answers })).toBe(true));
  });

  describe("minimum workload", () => {
    it.each([
      ["under_10", 11, false], ["under_10", 10, true],
      ["10_to_20", 21, false], ["10_to_20", 20, true],
      ["20_to_40", 41, false], ["20_to_40", 40, true],
      ["40_to_80", 81, false], ["40_to_80", 80, true],
      ["over_80", 168, true],
    ] as const)("a job of %s hours a week against a minimum of %i: matches %s", (band, minimum, expected) => {
      expect(matches({ minHoursPerWeek: minimum }, { hoursPerWeek: band })).toBe(expected);
    });
    it.each([["not sure", "unsure"], ["no answer", null], ["an answer it does not know", "lots"]])(
      "keeps a job with %s", (_label, answer) => expect(matches({ minHoursPerWeek: 168 }, { hoursPerWeek: answer })).toBe(true));
    it("keeps the bands' tops", () => expect(HOURS_PER_WEEK_TOP).toEqual({ under_10: 10, "10_to_20": 20, "20_to_40": 40, "40_to_80": 80, over_80: null }));
  });

  describe("when you can start", () => {
    it.each(["asap", "3_months"])("over three months rules out a site that answered %s", timing =>
      expect(matches({ earliestStart: "over_three_months" }, { facts: facts({ timing }) })).toBe(false));
    it.each(["this_year", "just_looking", "unsure"])("over three months keeps a site that answered %s", timing =>
      expect(matches({ earliestStart: "over_three_months" }, { facts: facts({ timing }) })).toBe(true));
    it("over three months keeps a site that gave no timing", () =>
      expect(matches({ earliestStart: "over_three_months" }, { facts: facts({}) })).toBe(true));
    it.each(["within_month", "one_to_three_months"] as const)("%s never rules a job out", start => {
      expect(matches({ earliestStart: start }, { facts: facts({ timing: "asap" }) })).toBe(true);
      expect(matches({ earliestStart: start }, { facts: facts({ timing: "3_months" }) })).toBe(true);
    });
  });

  it("never reads the site's robot answer", () => {
    expect(matches({ kinds: ["palletizing"] }, { robotKinds: ["humanoid"] })).toBe(true);
  });
});

describe("the preferences a company sends", () => {
  const parse = (value: unknown) => jobPreferencesInputSchema.safeParse(value).success;
  it("takes every row, or none", () => {
    expect(parse({})).toBe(true);
    expect(parse({ kinds: [...PILOT_OFFER_JOB_TYPES], states: "all_us", minHoursPerWeek: 168, maxKg: 0.1, earliestStart: "over_three_months" })).toBe(true);
    expect(parse({ states: ["TX", "CA"], maxKg: 100_000 })).toBe(true);
  });
  it.each([
    ["an unknown kind", { kinds: ["juggling"] }], ["a kind twice", { kinds: ["cleaning", "cleaning"] }], ["no kinds", { kinds: [] }],
    ["an unknown state", { states: ["ZZ"] }], ["a state twice", { states: ["TX", "TX"] }], ["no states", { states: [] }],
    ["a state's name", { states: ["Texas"] }], ["hours not whole", { minHoursPerWeek: 10.5 }], ["no hours", { minHoursPerWeek: 0 }],
    ["more hours than a week has", { minHoursPerWeek: 169 }], ["hours as text", { minHoursPerWeek: "20" }],
    ["a weight under the offer's least", { maxKg: 0.05 }], ["a weight over the offer's most", { maxKg: 100_001 }],
    ["a weight that is not a number", { maxKg: Number.NaN }], ["an unknown start", { earliestStart: "tomorrow" }],
    ["a site's timing answer", { earliestStart: "asap" }], ["any other field", { budget: 10 }], ["nothing at all", null],
  ])("refuses %s", (_label, value) => expect(parse(value)).toBe(false));

  it("reads back only a well-formed stored record", () => {
    const stored = { kinds: ["cleaning"], maxKg: 20, updatedAtIso: "2026-12-14T00:00:00.000Z" };
    expect(savedJobPreferences(stored)).toEqual(stored);
    expect(savedJobPreferences({ kinds: ["cleaning"] })).toBeNull();
    expect(savedJobPreferences({ kinds: ["juggling"], updatedAtIso: "2026-12-14T00:00:00.000Z" })).toBeNull();
    expect(savedJobPreferences("cleaning")).toBeNull();
  });

  it("says whether any row is stated", () => {
    expect(jobPreferencesStated(null)).toBe(false);
    expect(jobPreferencesStated({})).toBe(false);
    expect(jobPreferencesStated({ minHoursPerWeek: 1 })).toBe(true);
    expect(jobPreferencesStated({ earliestStart: "within_month" })).toBe(true);
  });
});

// The two tables are written apart (the site's question in `jobFacts.ts`, the tops here): they name the same bands.
describe("the hours-a-week bands", () => {
  it("has a top, or none, for every answer the site can give but \"Not sure\"", () => {
    const answers = JOB_FACT_CHOICES.hoursPerWeek.map(choice => choice.code).filter(code => code !== "unsure");
    expect(Object.keys(HOURS_PER_WEEK_TOP).sort()).toEqual([...answers].sort());
  });
});
