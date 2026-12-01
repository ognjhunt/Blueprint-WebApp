import { describe, expect, it } from "vitest";
import { APPLICATION_NO_ANSWER_AFTER_DAYS, JOB_CARD_TAG_LABELS, NO_SITE_ANSWER_YET, jobCardTagOf, noSiteAnswerYet } from "@/lib/companyJobActivity";

/**
 * C-13 (owner-approved, 2026-11-30): one tag for what a company already did on a job, the latest, on its Find jobs card and
 * its job page's response section alike.
 */
describe("what a company already did on a job, in one tag", () => {
  const at = (day: number) => `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`;

  it("names each answer and the ask for a video in the words of the owner's list", () => {
    expect([jobCardTagOf({ introduced: false, answer: { state: "interested", atIso: at(1) } }),
      jobCardTagOf({ introduced: false, answer: { state: "declined", atIso: at(1) } }),
      jobCardTagOf({ introduced: false, answer: { state: "needs_something", atIso: at(1) } }),
      jobCardTagOf({ introduced: false, videoAskedAtIso: at(1) })].map(result => result && JOB_CARD_TAG_LABELS[result.tag]))
      .toEqual(["Applied", "Not a fit", "Asked a question", "Asked for a video"]);
    expect(jobCardTagOf({ introduced: false, answer: { state: "interested", atIso: at(3) } })).toEqual({ tag: "applied", atIso: at(3) });
  });

  it("keeps the latest, and an introduction over everything", () => {
    expect(jobCardTagOf({ introduced: false, answer: { state: "interested", atIso: at(2) }, videoAskedAtIso: at(1) })?.tag).toBe("applied");
    expect(jobCardTagOf({ introduced: false, answer: { state: "interested", atIso: at(1) }, videoAskedAtIso: at(2) })?.tag).toBe("asked_video");
    expect(jobCardTagOf({ introduced: true, answer: { state: "interested", atIso: at(1) }, videoAskedAtIso: at(2) })?.tag).toBe("introduced");
    expect(JOB_CARD_TAG_LABELS.introduced).toBe("Agreed to meet");
  });

  it("reads the offer as before when the company did nothing else, and a fit last", () => {
    expect(jobCardTagOf({ introduced: false, offer: { state: "asked", atIso: at(2) }, fits: true })?.tag).toBe("asked");
    expect(jobCardTagOf({ introduced: false, answer: { state: "needs_something", atIso: at(1) }, offer: { state: "asked", atIso: at(2) } })?.tag)
      .toBe("asked");
    expect(jobCardTagOf({ introduced: false, answer: { state: "declined", atIso: at(3) }, offer: { state: "asked", atIso: at(2) } })?.tag)
      .toBe("not_a_fit");
    // An Apply sent with the company's offer reads as the offer it sent.
    expect(jobCardTagOf({ introduced: false, answer: { state: "interested", atIso: at(3) }, offer: { state: "sent", atIso: at(3) } })?.tag)
      .toBe("sent");
    expect(jobCardTagOf({ introduced: false, fits: true })).toEqual({ tag: "fits", atIso: null });
    expect(jobCardTagOf({ introduced: false })).toBeNull();
  });
});

/**
 * C2-10 (owner-approved, 2026-11-30): an application the site never acted on stayed "Applied" for ever. Fourteen days after
 * it, with no decision from the site, the company's card and job page say so, with no promise.
 */
describe("an application the site has not decided on", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.parse("2026-11-30T12:00:00.000Z");
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();

  it("reads as not answered yet from fourteen days after Apply, and only then", () => {
    expect(APPLICATION_NO_ANSWER_AFTER_DAYS).toBe(14);
    expect(NO_SITE_ANSWER_YET).toBe("No answer from the site yet.");
    expect(noSiteAnswerYet({ tag: "applied", atIso: daysAgo(14) }, now)).toBe(true);
    expect(noSiteAnswerYet({ tag: "applied", atIso: daysAgo(30) }, now)).toBe(true);
    expect(noSiteAnswerYet({ tag: "applied", atIso: new Date(now - 14 * DAY_MS + 60_000).toISOString() }, now)).toBe(false);
    // Only an application: never another tag, an introduction, or an application with no date.
    for (const tag of ["not_a_fit", "asked_question", "asked_video", "introduced", "sent", "asked", "fits"] as const)
      expect(noSiteAnswerYet({ tag, atIso: daysAgo(20) }, now)).toBe(false);
    expect(noSiteAnswerYet({ tag: "applied", atIso: null }, now)).toBe(false);
    expect(noSiteAnswerYet(null, now)).toBe(false);
    expect(NO_SITE_ANSWER_YET).not.toMatch(/will|soon|expect|promise/i);
  });
});
