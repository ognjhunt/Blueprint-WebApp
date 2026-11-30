// @vitest-environment node
/**
 * "Know if the visit is worth it" (owner, 2026-11-30): the approval email tells a deployment company the job packet says
 * whether a site visit is worth making, and the visit confirms; no company email says it can decide without a visit.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
vi.mock("../utils/accountInvitations", () => ({ robotTeamAccountInvitation: () => "invitation-fixture" }));
const { accessApprovedEmail, newJobEmail, openJobsEmail, jobDigestEmail } = await import("../utils/robotTeamAccessEmails");
const { VISIT_WORTH_IT_LINE } = await import("../../client/src/lib/publicCopy");

describe("the company emails", () => {
  it("the approval email says the job packet tells whether a site visit is worth it", () => {
    const email = accessApprovedEmail({ name: "Ada Example", email: "ada@example.com", source: "application" } as never);
    expect(email.body).toContain(VISIT_WORTH_IT_LINE);
  });

  it("no company email says a company can decide without a visit", () => {
    const bodies = [accessApprovedEmail({ name: "Ada", email: "ada@example.com", source: "invite" } as never).body,
      newJobEmail({ to: "ada@example.com", jobUrl: "https://tryblueprint.io/jobs/x" }).body,
      openJobsEmail({ to: "ada@example.com" }).body,
      jobDigestEmail({ to: "ada@example.com", day: "2026-11-29", jobs: [{ jobUrl: "https://tryblueprint.io/jobs/x" }], more: 0,
        findJobsUrl: "https://tryblueprint.io/jobs" }).body];
    for (const body of bodies) expect(body).not.toMatch(/without (?:a )?visit/i);
  });
});
