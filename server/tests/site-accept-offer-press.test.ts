/**
 * The press a site's emails name beside an application (stress test 2026-12-03, M-02): a company that sent its deployment
 * offer is shown in its own card with the offer's one press, "Accept this offer" (`offerOfApplicant`, F3), on a page that
 * names it; every other application with Accept. The answer email, the 15-minute digest and the 3-day reminder said
 * "press Accept" for both.
 */
import { describe, expect, it } from "vitest";
import { ACCEPT_OFFER_PRESS, ACCEPT_PRESS, EITHER_PRESS } from "../utils/siteAcceptPress";
import { companyAnswersDigestCopy } from "../utils/taskLifecycleNotifications";
import { applicationReminderCopy } from "../utils/siteApplicationReminders";

const URL = "https://tryblueprint.io/capture-upload/token#responses";
const applied = (name: string | null, offer: boolean) => ({ state: "interested" as const, introductionOffered: true, questionOnPage: false,
  ...(name ? { name } : {}), ...(offer ? { offer: true } : {}) });

describe("the answer email and its digest", () => {
  it("name \"Accept this offer\" for a named company that sent its offer, Accept otherwise", () => {
    expect(companyAnswersDigestCopy(URL, [applied("North Robotics", true)]).body).toContain(ACCEPT_OFFER_PRESS);
    expect(companyAnswersDigestCopy(URL, [applied("North Robotics", false)]).body).toContain(ACCEPT_PRESS);
    // Not named (an unproven poster): the card shows Accept, whatever the company sent.
    expect(companyAnswersDigestCopy(URL, [applied(null, true)]).body).toContain(ACCEPT_PRESS);
  });

  it("name both presses for a group that holds both, and one for a group of one kind", () => {
    const both = companyAnswersDigestCopy(URL, [applied("North Robotics", true), applied("South Robotics", false)]).body;
    expect(both).toContain(EITHER_PRESS);
    const offers = companyAnswersDigestCopy(URL, [applied("North Robotics", true), applied("South Robotics", true)]).body;
    expect(offers).toContain(ACCEPT_OFFER_PRESS);
    expect(offers).not.toContain(ACCEPT_PRESS);
  });
});

describe("the 3-day reminder", () => {
  it("names the press the waiting cards show", () => {
    expect(applicationReminderCopy(URL, 1, ["North Robotics"], 1).body).toContain(ACCEPT_OFFER_PRESS);
    expect(applicationReminderCopy(URL, 1, ["North Robotics"], 0).body).toContain(ACCEPT_PRESS);
    expect(applicationReminderCopy(URL, 2, ["North Robotics", "South Robotics"], 1).body)
      .toContain(EITHER_PRESS);
    // Unnamed (unproven poster, or a company that may not be named): Accept, as the cards show.
    expect(applicationReminderCopy(URL, 2, [], 2).body).toContain(ACCEPT_PRESS);
    expect(applicationReminderCopy(URL, 1).body).toContain(ACCEPT_PRESS);
  });
});
