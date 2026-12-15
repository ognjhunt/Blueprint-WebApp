// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null }));

import { arrivalSourceKey, introductionFurthest, introductionsByFurthestState, isApprovedNotYetIn, outcomeAnswersByDay,
  publishedOffersByKind, realSiteJobsStarted, shareToFirstAnswer, shareToFirstAnswerNumbers, tallyBySource } from "../utils/goalCounts";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";

const answer = (firstAnsweredAtIso: string | null, state = "interested") => ({ state, recordedBy: "company", firstAnsweredAtIso });
const by = (state: string, atIso: string, side: "site" | "company" = "company") => ({ by: side, state, atIso });

describe("the owner's goal, in counts", () => {
  it("tallies jobs and applications by source tag, with none for a record that has none, and nothing else", () => {
    expect(arrivalSourceKey({ ref: "meetup", utmSource: "LinkedIn", utmMedium: "social", utmCampaign: "dec", referrerHost: "news.example" }))
      .toBe("ref=meetup|utm_source=linkedin|utm_medium=social|utm_campaign=dec|from=news.example");
    expect(arrivalSourceKey({ email: "someone@example.com", name: "Someone" })).toBe("none");
    expect(tallyBySource([{ ref: "a" }, { ref: "a" }, undefined, null, { referrerHost: "x.example" }]))
      .toEqual({ "ref=a": 2, none: 2, "from=x.example": 1 });
  });

  it("counts an approved deployment company that has not accepted the current Terms signed in, and no other", () => {
    expect(isApprovedNotYetIn({ status: "approved", partnerRole: "deployment" })).toBe(true);
    expect(isApprovedNotYetIn({ status: "approved", termsAcceptance: { termsVersion: "old" } })).toBe(true);
    expect(isApprovedNotYetIn({ status: "applied" })).toBe(false);
    expect(isApprovedNotYetIn({ status: "approved", partnerRole: "technology" })).toBe(false);
    expect(isApprovedNotYetIn(null)).toBe(false);
  });

  it("measures hours from a job being shared to its first answer, and says when the time is not on record", () => {
    const shared = "2026-12-01T00:00:00.000Z";
    expect(shareToFirstAnswer(shared, [])).toEqual({ state: "none" });
    expect(shareToFirstAnswer(shared, [answer("2026-12-01T06:00:00.000Z"), answer("2026-12-01T03:00:00.000Z")])).toEqual({ state: "at", hours: 3 });
    expect(shareToFirstAnswer(shared, [answer(null)])).toEqual({ state: "unknown" });
    expect(shareToFirstAnswer(null, [answer("2026-12-01T03:00:00.000Z")])).toEqual({ state: "unknown" });
    // Not a company's answer: not counted.
    expect(shareToFirstAnswer(shared, [{ state: "interested", recordedBy: "someone", firstAnsweredAtIso: "2026-12-01T01:00:00.000Z" }]))
      .toEqual({ state: "none" });
    expect(shareToFirstAnswerNumbers([
      { sharedAtIso: shared, answers: [answer("2026-12-01T02:00:00.000Z")] },
      { sharedAtIso: shared, answers: [answer("2026-12-02T00:00:00.000Z")] },
      { sharedAtIso: shared, answers: [answer(null)] },
      { sharedAtIso: shared, answers: [] },
    ])).toEqual({ shared: 4, answered: 3, timeUnknown: 1, medianHours: 13 });
  });

  it("puts each introduction at the furthest step either side reached, the new ones included", () => {
    expect(introductionFurthest({ outcomes: [] })).toEqual({ furthest: "no_answer", endedNotGoingAhead: false });
    expect(introductionFurthest({ outcomes: [by("met", "2026-12-01T00:00:00Z"), by("robot_working", "2026-12-02T00:00:00Z", "site")] }).furthest)
      .toBe("robot_working");
    expect(introductionFurthest({ outcomes: [by("robot_on_site", "2026-12-01T00:00:00Z"), by("not_going_ahead", "2026-12-02T00:00:00Z", "site")] }))
      .toEqual({ furthest: "robot_on_site", endedNotGoingAhead: true });
    expect(introductionFurthest({ outcomes: [], progress: { visitAtIso: "2026-12-01T00:00:00Z" } }).furthest).toBe("site_visit");
    expect(introductionFurthest({ outcomes: [by("installed", "2026-11-01T00:00:00Z")] }).furthest).toBe("robot_on_site");
    expect(introductionFurthest({ outcomes: [by("met", "2026-11-01T00:00:00Z")], cancelledAtIso: "2026-11-02T00:00:00Z" }).furthest).toBe("cancelled");
    const { byFurthest, endedNotGoingAhead } = introductionsByFurthestState([
      { outcomes: [] }, { outcomes: [by("pilot_agreed", "2026-12-01T00:00:00Z")] }, { outcomes: [by("robot_stopped", "2026-12-01T00:00:00Z")] },
      { outcomes: [by("not_going_ahead", "2026-12-01T00:00:00Z")] }]);
    expect(byFurthest).toEqual({ no_answer: 2, no_contact_yet: 0, met: 0, site_visit: 0, pilot_agreed: 1, robot_on_site: 0, robot_working: 0,
      robot_stopped: 1, cancelled: 0 });
    expect(endedNotGoingAhead).toBe(1);
  });

  const offer = (kinds: string[], published = true) => ({ published, kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" } });
  const zeroKinds = Object.fromEntries(PILOT_OFFER_JOB_TYPES.map(kind => [kind, 0]));

  it("counts published offers under each kind they take, every kind listed at 0, and leaves out unpublished, excluded and malformed ones", () => {
    expect(publishedOffersByKind([], new Set())).toEqual({ offers: 0, companies: 0, byKind: zeroKinds });
    expect(Object.keys(publishedOffersByKind([], new Set()).byKind)).toEqual([...PILOT_OFFER_JOB_TYPES]);
    const out = publishedOffersByKind([
      { id: "a", data: offer(["palletizing"]) },
      { id: "b", data: { ...offer(["cleaning", "sorting"]), moreOffers: [offer(["palletizing"]), offer(["transport"], false)], morePublished: true } },
      { id: "c", data: offer(["transport"], false) },
      { id: "test", data: offer(["other"]) },
      { id: "d", data: { published: true, kinds: [], terms: {} } },
      { id: "e", data: { ...offer(["unloading"], false), moreOffers: [offer(["unloading"]), "nonsense", { published: true }], morePublished: true } },
    ], new Set(["test"]));
    expect(out.offers).toBe(4);
    expect(out.companies).toBe(3);
    expect(out.byKind).toEqual({ ...zeroKinds, palletizing: 2, cleaning: 1, sorting: 1, unloading: 1 });
  });

  it("counts a real site job once in each window it started in, and the ones with no readable start apart", () => {
    const now = Date.parse("2026-12-15T12:00:00.000Z");
    const day = 86400000;
    const site = (createdAt: unknown, extra: Record<string, unknown> = {}) => ({ request: { buyerType: "site_operator" }, createdAt, ...extra });
    const stamp = (ms: number) => ({ toDate: () => new Date(ms) });
    const out = realSiteJobsStarted([
      site(stamp(now - 1000)),
      site(new Date(now - 6 * day).toISOString()),
      site(new Date(now - 7 * day).toISOString()),
      site(new Date(now - 7 * day + 1).toISOString()),
      site(new Date(now - 29 * day)),
      site(stamp(now - 30 * day)),
      site(new Date(now + 1000).toISOString()),
      site(undefined),
      site("not a date"),
      site(12345),
      { request: { buyerType: "company" }, createdAt: stamp(now) },
      site(stamp(now), { internal_test: { label: "x" } }),
    ], now);
    expect(out.last7Days).toBe(4);
    expect(out.last30Days).toBe(6);
    expect(out.startUnknown).toBe(3);
  });

  it("counts outcome answers by UTC day and state, days ascending and states in the order the page lists them", () => {
    const out = outcomeAnswersByDay([
      { outcomes: [by("robot_working", "2026-12-10T23:59:59Z"), by("met", "2026-12-09T10:00:00Z", "site"), by("still_talking", "2026-12-09T11:00:00Z")] },
      { outcomes: [by("met", "2026-12-09T12:00:00Z"), by("not_going_ahead", "2026-12-10T00:00:00+02:00"), by("met", "not a time"),
        { by: "nobody", state: "met", atIso: "2026-12-09T00:00:00Z" }, { by: "site", state: "bogus", atIso: "2026-12-09T00:00:00Z" }] },
      { outcomes: "nonsense" }, null,
    ]);
    expect(out.answers).toBe(5);
    expect(Object.keys(out.byDay)).toEqual(["2026-12-09", "2026-12-10"]);
    expect(out.byDay["2026-12-09"]).toEqual({ met: 2, not_going_ahead: 1, still_talking: 1 });
    expect(Object.keys(out.byDay["2026-12-09"])).toEqual(["met", "not_going_ahead", "still_talking"]);
    expect(out.byDay["2026-12-10"]).toEqual({ robot_working: 1 });
  });
});
