import { describe, expect, it } from "vitest";
import { questionsThatMatter, type MatterOffer } from "../../src/lib/questionsThatMatter";
import { TAPS_MAX, fitQuestionKeys, postingTapKeys, type TapAnswers } from "../../src/lib/adaptiveTaps";
import type { PilotFitFact, PilotOfferBody, SiteProvides } from "../../src/lib/pilotOffers";

/**
 * Spec 2026-12-09, part J: the questions that matter are the ones the deployment offers that fit the job could not check, at
 * most three, the one most offers are waiting on first; with no fitting offer, the first three unanswered fit questions.
 */
const body = (siteProvides: SiteProvides[] = []): PilotOfferBody => ({
  kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: "two_shifts", states: "all_us" },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides, earliestStart: "within_month", afterPilot: "undecided" },
} as unknown as PilotOfferBody);
const offer = (unknown: PilotFitFact[], extra: Partial<MatterOffer> & { provides?: SiteProvides[] } = {}): MatterOffer => {
  const { provides, ...rest } = extra;
  return { unknown, offer: body(provides), ...rest };
};
const pallet = (answers: TapAnswers = {}) => fitQuestionKeys({ taskFamily: "Palletizing", answers });

describe("questionsThatMatter", () => {
  it("gives today's first three unknown fit questions, not from offers, when there is no offer", () => {
    for (const offers of [null, undefined, []]) {
      const result = questionsThatMatter({ offers, fitKeys: pallet(), answers: {} });
      expect(result).toEqual({ keys: postingTapKeys({ taskFamily: "Palletizing", answers: {} }), fromOffers: false });
      expect(result.keys).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours"]);
    }
  });

  it("puts the question most offers are waiting on first", () => {
    const result = questionsThatMatter({ offers: [offer(["hours"]), offer(["hours", "weight"])], fitKeys: pallet(), answers: {} });
    expect(result.fromOffers).toBe(true);
    expect(result.keys.slice(0, 2)).toEqual(["hours", "maxLoadedWeightKg"]);
    expect(result.keys).not.toContain("peakPerMinute");
  });

  it("breaks a tie in the fit order, then the space order", () => {
    const result = questionsThatMatter({ offers: [offer(["hours", "weight"], { provides: ["wifi", "power"] })], fitKeys: pallet(), answers: {} });
    expect(result.keys).toEqual(["maxLoadedWeightKg", "hours", "power"]);
    expect(questionsThatMatter({ offers: [offer(["hours", "weight"], { provides: ["wifi", "power"] })], fitKeys: pallet(), answers: {}, max: 5 }).keys)
      .toEqual(["maxLoadedWeightKg", "hours", "power", "network"]);
  });

  it("never returns a question the job's kind does not ask (a Cleaning job is never asked size or weight)", () => {
    const fitKeys = fitQuestionKeys({ taskFamily: "Cleaning", answers: {} });
    const result = questionsThatMatter({ offers: [offer(["size", "weight", "hours"])], fitKeys, answers: {} });
    expect(result).toEqual({ keys: ["hours"], fromOffers: true });
    const none = questionsThatMatter({ offers: [offer(["size", "weight"])], fitKeys, answers: {} });
    expect(none.fromOffers).toBe(false);
    for (const key of none.keys) expect(["size", "weight", "maxLoadedWeightKg"]).not.toContain(key);
  });

  it("never returns an answered fact, a Not sure, or a weight given as a range only partly under a limit", () => {
    const offers = [offer(["weight", "hours", "rate"], { weightPartly: true })];
    const answers = { weight: "15_30kg", hours: "unsure", peakPerMinute: "12" };
    const result = questionsThatMatter({ offers, fitKeys: pallet(answers), answers });
    expect(result.keys).toEqual([]);
    expect(result.fromOffers).toBe(false);
  });

  it("never returns the place, the robot or the kind of job", () => {
    const result = questionsThatMatter({ offers: [offer(["region", "robot", "job_type"]), offer(["region"])], fitKeys: pallet(), answers: {} });
    expect(result.fromOffers).toBe(false);
    expect(result.keys).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours"]);
  });

  it("asks for power when an offer asks the site for it and power is not answered, but not with space off", () => {
    const answers = { maxLoadedWeightKg: "20", peakPerMinute: "10", hours: "one_shift" };
    const offers = [offer([], { provides: ["power"] })];
    expect(questionsThatMatter({ offers, fitKeys: pallet(answers), answers })).toEqual({ keys: ["power"], fromOffers: true });
    expect(questionsThatMatter({ offers, fitKeys: pallet(answers), answers, space: false })).toEqual({ keys: [], fromOffers: false });
    // A "Not sure" is an answer: not asked again.
    expect(questionsThatMatter({ offers, fitKeys: pallet(answers), answers: { ...answers, power: "unsure" } }).keys).toEqual([]);
    // Something the space answers do not cover is not asked.
    expect(questionsThatMatter({ offers: [offer([], { provides: ["a_person", "storage"] })], fitKeys: pallet(answers), answers }).keys).toEqual([]);
  });

  it("ignores an offer that is not a fit and one whose request was declined, ended or refused", () => {
    const offers = [
      offer(["hours"], { notAFit: {} }),
      offer(["hours"], { request: { state: "declined", requestedAtIso: "2026-12-01T00:00:00.000Z" } }),
      offer(["hours"], { request: { state: "ended", requestedAtIso: "2026-12-01T00:00:00.000Z" } }),
      offer(["hours"], { request: { state: "refused", requestedAtIso: "2026-12-01T00:00:00.000Z" } }),
      offer(["weight"], { request: { state: "requested", requestedAtIso: "2026-12-01T00:00:00.000Z" } }),
    ];
    expect(questionsThatMatter({ offers, fitKeys: pallet(), answers: {} })).toEqual({ keys: ["maxLoadedWeightKg"], fromOffers: true });
  });

  it("keeps at most max, three by default", () => {
    const offers = [offer(["weight", "rate", "hours"], { provides: ["floor_space", "power", "wifi"] })];
    expect(questionsThatMatter({ offers, fitKeys: pallet(), answers: {} }).keys).toHaveLength(TAPS_MAX);
    expect(questionsThatMatter({ offers, fitKeys: pallet(), answers: {}, max: 1 }).keys).toEqual(["maxLoadedWeightKg"]);
    expect(questionsThatMatter({ offers: null, fitKeys: pallet(), answers: {}, max: 2 }).keys).toEqual(["maxLoadedWeightKg", "peakPerMinute"]);
  });
});
