// @vitest-environment node
/**
 * Finding G-07 (owner, 2026-11-29): every email that carries the site's private job link (the owner link, which opens
 * the job without a password) says, once, "This link opens your job without a password, so please don't forward it."
 * The job link email, "Email me a new link", "Your jobs", the offer notice and the reply reminder said it; the answer
 * emails, the introduction email, the action-needed email and the video ask did not. OFFLINE: pure builders.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const LINE = "This link opens your job without a password, so please don't forward it.";
const URL = "https://tryblueprint.io/capture-upload/owner-token.signed";
const ID = "req-private-line";
const once = (body: string) => body.split(LINE).length - 1;

describe("the one line every email with the site's private link carries", () => {
  it("is in each answer email, the introduction email, the action-needed email and the video ask, once", async () => {
    const { buildTaskLifecycleNotification, buildIntroductionMadeSiteNotification } = await import("../utils/taskLifecycleNotifications");
    const { buildSiteActionNotification } = await import("../utils/siteActionNeeded");
    const { siteVideoAskedEmail } = await import("../utils/videoAsks");
    const bodies: Array<[string, string]> = [
      ...(["interested", "tested_can_do", "needs_something", "declined"] as const).map(state => [`company_answered ${state}`,
        buildTaskLifecycleNotification({ requestId: ID, milestone: "company_answered", to: "owner@site.example.test", captureUrl: URL,
          eventId: `A-${state}`, companyAnswerState: state, introductionOffered: true, questionOnPage: true }).body] as [string, string]),
      ["introduction_made_site (fallback)", buildTaskLifecycleNotification({ requestId: ID, milestone: "introduction_made_site",
        to: "owner@site.example.test", captureUrl: URL, eventId: "north" }).body],
      ["introduction_made_site", buildIntroductionMadeSiteNotification({ requestId: ID, to: "owner@site.example.test", companyId: "north",
        company: { name: "North Robotics", email: "ops@north-robotics.example.test" }, captureUrl: URL }).body],
      ["site action needed", buildSiteActionNotification({ requestId: ID, to: "owner@site.example.test", captureUrl: URL,
        ask: { key: "first_video", title: "Add your video", nextStep: "Open your job and add the video." } }).body],
      ["video ask", siteVideoAskedEmail(ID, "owner@site.example.test").body],
    ];
    for (const [name, body] of bodies) {
      expect(body.includes("/capture-upload/"), name).toBe(true);
      expect(once(body), name).toBe(1);
    }
  });

  it("is the line the emails that already said it use, word for word", async () => {
    const { siteOfferNoticeCopy } = await import("../utils/siteOfferNotice");
    const { siteReplyReminderCopy } = await import("../utils/siteReplyReminders");
    const { buildTaskLifecycleNotification } = await import("../utils/taskLifecycleNotifications");
    const { applicationReminderCopy } = await import("../utils/siteApplicationReminders");
    const { pilotRequestEndedSiteEmail } = await import("../utils/pilotRequestWaits");
    for (const body of [siteOfferNoticeCopy(URL).body, siteReplyReminderCopy(URL).body, applicationReminderCopy(URL, 2).body,
      pilotRequestEndedSiteEmail({ companyName: "North Robotics", jobUrl: `${URL}#offers` }).body,
      buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: "owner@site.example.test", captureUrl: URL,
        captureRegion: "us" }).body]) expect(once(body)).toBe(1);
  });
});
