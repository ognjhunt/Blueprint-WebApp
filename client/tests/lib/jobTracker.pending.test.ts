import { describe, expect, it } from "vitest";
import { jobTrackerSteps } from "@/lib/jobTracker";
import type { SiteCompanyActivity } from "@/lib/companyResponses";

/**
 * An introduction on its way (the site accepted, or a company confirmed the site's request, and the emails are being
 * sent: `introductionPending`) is an acceptance (stress test lane H, 2026-11-29: the tracker said "Press Accept below to
 * meet a company" while the card above said "Confirmed. We are emailing you both" and there was nothing to press). The
 * job page's own rule for "accepted" counts it (`accepted` in `SiteAnswer.tsx`).
 */
describe("the site's job tracker with an introduction on its way", () => {
  it("shows Accepted done, not a step that asks the site to press Accept", () => {
    const activity: SiteCompanyActivity = { interested: true, views: 2, firstAnswerAtIso: "2026-11-29T09:00:00.000Z", entries: [
      { kind: "answered", alias: "Company A", atIso: "2026-11-29T09:00:00.000Z", state: "interested", introductionPending: true } as never] };
    const steps = jobTrackerSteps({ state: "visible", sharedAtIso: "2026-11-29T08:00:00.000Z" }, activity);
    expect(steps.map(step => `${step.key}:${step.state}`).slice(0, 5))
      .toEqual(["posted:done", "looking:done", "responses:done", "introduced:done", "visit:current"]);
    expect(steps.map(step => step.detail)).not.toContain("Press Accept below to meet a company");
  });
});
