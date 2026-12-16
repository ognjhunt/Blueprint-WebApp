// @vitest-environment node
/**
 * A deployment company's job list (owner, 2026-12-16, the approved mockup): each card carries, under neutral keys and as
 * numbers only, the job's hours a week (exact, else its band) and the company's own hourly rate range from its offer
 * that fits the job, so its page can say what the job is worth at its own rate. Never what a site pays; no key or string
 * the payload price guard bans.
 */
import { describe, expect, it, vi } from "vitest";
import type { OfferForFit } from "../utils/companyOffers";
import type { PilotFitJob } from "../../client/src/lib/pilotOfferFit";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: { firestore: { FieldValue: {} } }, dbAdmin: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { jobHoursMarksOf, ownHourlyOf } = await import("../utils/pilotOffers");
const { payloadPriceFindings } = await import("../../scripts/qa/price-statements");

const offer = (kinds: OfferForFit["body"]["kinds"], terms: Partial<OfferForFit["body"]["terms"]>): OfferForFit => ({ robotKinds: [],
  body: { kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided", ...terms } } });
const JOB: PilotFitJob = { kind: "packing_kitting", taskFamily: "", facts: null, usState: "TX" };
const BY_ROBOT = offer(["packing_kitting"], { sitePays: { kind: "by_robot" },
  fleet: [{ kind: "arm", rates: { hour: 18 } }, { kind: "mobile_arm", rates: { hour: 24, day: 150 } }, { kind: "humanoid", rates: { month: 2900 } }] });

describe("the job's hours a week", () => {
  it("is the exact number the site typed, else its band, else nothing", () => {
    expect(jobHoursMarksOf({ job_numbers: { weekHours: 40 }, job_facts: { hoursPerWeek: "20_to_40" } })).toEqual({ weekHours: 40 });
    expect(jobHoursMarksOf({ job_facts: { hoursPerWeek: "20_to_40" } })).toEqual({ weekHoursBand: "20_to_40" });
    expect(jobHoursMarksOf({})).toEqual({});
  });

  it("drops the exact number once the site changes or removes its answer to the hours question", () => {
    // Posted with 40 hours; the site later answers "Under 10" on the job page, which leaves `job_numbers` as it was.
    expect(jobHoursMarksOf({ job_numbers: { weekHours: 40 }, job_facts: { hoursPerWeek: "under_10" } })).toEqual({ weekHoursBand: "under_10" });
    expect(jobHoursMarksOf({ job_numbers: { weekHours: 40 }, job_facts: {} })).toEqual({});
    expect(jobHoursMarksOf({ job_numbers: { weekHours: 40 } })).toEqual({});
  });
});

describe("the company's own hourly rate for the job", () => {
  it("is the least and most hourly rate among the fitting offer's robots", () => {
    expect(ownHourlyOf([BY_ROBOT], JOB)).toEqual({ low: 18, high: 24 });
  });

  it("is the offer of the job's kind when several fit, and none for another way of charging or no hourly rate", () => {
    const other = offer(["sorting", "packing_kitting"], { sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 30 } }] });
    expect(ownHourlyOf([offer(["sorting"], { sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 9 } }] }), BY_ROBOT], JOB))
      .toEqual({ low: 18, high: 24 });
    expect(ownHourlyOf([other], JOB)).toEqual({ low: 30, high: 30 });
    expect(ownHourlyOf([offer(["packing_kitting"], { sitePays: { kind: "monthly", low: 2000, high: 3000 } })], JOB)).toBeUndefined();
    expect(ownHourlyOf([offer(["packing_kitting"], { sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { day: 150 } }] })], JOB)).toBeUndefined();
    expect(ownHourlyOf([offer(["palletizing"], { sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 18 } }] })], JOB)).toBeUndefined();
  });

  it("passes the payload price guard as a card carries it", () => {
    const card = { id: "job-1", ...jobHoursMarksOf({ job_numbers: { weekHours: 40 }, job_facts: { hoursPerWeek: "20_to_40" } }), weekHoursBand: "20_to_40", ownHourly: ownHourlyOf([BY_ROBOT], JOB) };
    expect(payloadPriceFindings({ items: [card] })).toEqual([]);
  });
});
