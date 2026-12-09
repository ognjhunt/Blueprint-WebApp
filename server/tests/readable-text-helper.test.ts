// @vitest-environment node
import { describe, expect, it } from "vitest";
import { withoutLinkTokens } from "./helpers/readableText";
import { createAccountInvitationToken, createAccountSignInToken } from "../utils/request-review-auth";
import { createJobOutcomeToken } from "../utils/jobOutcomeToken";

// The outreach approval email's guard (`outreach-company-owner-notice.test.ts`), whose invitation token tripped it.
const OUTREACH_GUARD = /vendor|integrator|OEM|\$\d|price/i;
// A signed pair in its exact shape: base64url JSON payload, a dot, a 43-letter base64url HMAC-SHA256.
const SIGNED = `${Buffer.from('{"email":"ops@oem-price.example"}').toString("base64url")}.OEMpilotPrice1000abcdefghijABCDEFGHIJ012345`;

describe("withoutLinkTokens (the word guards' text)", () => {
  it("takes out a link's random token and nothing a person reads", () => {
    expect(SIGNED.split(".")[1]).toHaveLength(43);
    const text = `Our price is $5 for the OEM pilot.\nOpen: https://tryblueprint.io/signup/business?invitation=${SIGNED}\n`
      + `See https://tryblueprint.io/pricing and https://tryblueprint.io/jobs/vendor-integrator.`;
    const read = withoutLinkTokens(text);
    expect(read).not.toContain(SIGNED.split(".")[1]);
    expect(read).toContain("https://tryblueprint.io/signup/business?invitation=<token>\n");
    // The words, and each link's readable path, are all still there for the guards.
    expect(read).toContain("Our price is $5 for the OEM pilot.");
    expect(read).toContain("https://tryblueprint.io/pricing");
    expect(read).toContain("https://tryblueprint.io/jobs/vendor-integrator.");
  });

  it("stops a link at an escaped newline in stored JSON, so the words after it are still read", () => {
    const stored = JSON.stringify({ body: "https://tryblueprint.io/a?t=AAAAAAAAAAAAAAAAAAAAAAAAAAAA\nThe price" });
    expect(withoutLinkTokens(stored)).toContain("\\nThe price");
  });

  it("leaves every readable part of a link for the guards: slugs, paths of words, phones, emails, prices", () => {
    const survives: Array<[string, RegExp]> = [
      ["https://tryblueprint.io/jobs/secret-plant-1-secret-street-austin", /Secret/i],
      ["https://tryblueprint.io/j?site=Secret_Plant_1_Secret_Street_Austin_TX", /Secret/i],
      ["https://tryblueprint.io/deployment-pricing-per-robot-month", /\bpricing\b/i],
      ["https://tryblueprint.io/c/512-555-0123-front-desk-dock-4-north-entrance", /\b512-555-0123\b/],
      ["https://tryblueprint.io/contact?email=first.last@secret-plant.example.test", /secret-plant/i],
      ["https://tryblueprint.io/j?where=1%20Secret%20Street%2C%20Austin%20TX%2078701", /Secret/i],
      ["https://tryblueprint.io/pricing", /\bpricing\b/i],
      ["Robots from $5 an hour", /\$\d/],
      // A token parameter's value that is words, not one unbroken run, is read too.
      ["https://tryblueprint.io/x?token=secret.plant.price.list.for.the.whole.site", /price/i],
    ];
    for (const [text, guard] of survives) {
      const read = withoutLinkTokens(`Open ${text} now`);
      expect(read, text).toBe(`Open ${text} now`);
      expect(read, text).toMatch(guard);
    }
  });

  it("masks the tokens the real link builders mint, in a path and as a token parameter's value", () => {
    for (let i = 0; i < 200; i += 1) {
      const invitation = createAccountInvitationToken({ email: `ops${i}@north-plant.example`, workspaceType: "robot_team",
        sourceId: `rec-${i}`, revision: "2026-12-09T00:00:00.000Z" });
      const signIn = createAccountSignInToken({ email: `ops${i}@north-plant.example`, sourceId: `co-${i}`, revision: "r1", job: "job-1" });
      const outcome = createJobOutcomeToken({ requestId: `job-${i}`, companyId: "co-1", by: "site", state: "met" });
      const body = `Set up: https://tryblueprint.io/signup/business?invitation=${encodeURIComponent(invitation)}\n`
        + `Job: https://tryblueprint.io/jobs/j-1?link=${encodeURIComponent(signIn)}#your-response\n`
        + `Outcome: https://tryblueprint.io/api/job-outcomes/${outcome}\n`
        + `Find jobs: https://tryblueprint.io/sign-in?next=%2Fcontact%2Frobot-team&link=${encodeURIComponent(signIn)}\n`
        + `Unsubscribe: https://tryblueprint.io/api/growth/email/unsubscribe?token=sHdiCLeBgd-HpdYnjwUfo4kDX8wgEgJGxJq_kfDuTn2-usd8InCw\n`
        + `List: https://tryblueprint.io/your-jobs/yj1.sHdiCLeBgd-HpdYnjwUfo4kDX8wgEgJGxJq_kfDuTn2-usd8InCw`;
      expect(withoutLinkTokens(body)).toBe("Set up: https://tryblueprint.io/signup/business?invitation=<token>\n"
        + "Job: https://tryblueprint.io/jobs/j-1?link=<token>#your-response\n"
        + "Outcome: https://tryblueprint.io/api/job-outcomes/<token>\n"
        + "Find jobs: https://tryblueprint.io/sign-in?next=%2Fcontact%2Frobot-team&link=<token>\n"
        + "Unsubscribe: https://tryblueprint.io/api/growth/email/unsubscribe?token=<token>\n"
        + "List: https://tryblueprint.io/your-jobs/<token>");
    }
  });

  it("keeps the outreach guard from tripping on a token that holds OEM and price, and still trips it on the words", () => {
    const link = `https://tryblueprint.io/signup/business?invitation=${encodeURIComponent(SIGNED)}`;
    expect(link).toMatch(OUTREACH_GUARD);
    expect(withoutLinkTokens(`Set up your account:\n${link}\n`)).not.toMatch(OUTREACH_GUARD);
    expect(withoutLinkTokens(`Set up your account:\n${link}\nAs an OEM partner`)).toMatch(OUTREACH_GUARD);
  });
});
