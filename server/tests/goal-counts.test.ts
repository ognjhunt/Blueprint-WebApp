// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null }));

import { arrivalSourceKey, introductionFurthest, introductionsByFurthestState, isApprovedNotYetIn, shareToFirstAnswer,
  shareToFirstAnswerNumbers, tallyBySource } from "../utils/goalCounts";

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
});
