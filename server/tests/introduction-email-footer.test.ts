// @vitest-environment node
/**
 * An introduction's reply goes to the other side (`outboxSendIdentity`), so its footer must not tell the reader that a
 * reply reaches Blueprint (stress test 2026-11-29, lane J, J-02): a site asking Blueprint something would be writing to
 * the company. Every other outbox email keeps the default line, whose replies do reach Blueprint.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));

import { outboxFooterNote, outboxSendIdentity } from "../utils/captureOutbox";
import { brandedEmail } from "../utils/emailLayout";

const site = { kind: "introduction_made_site", replyTo: "ops-buyer@company-a.example.test" };
const company = { kind: "introduction_made_company", replyTo: "plant-lead@site-b.example.test" };
const ordinary = { kind: "site_video_asked", replyTo: null };

describe("the footer's reply line follows where a reply really goes", () => {
  it("an introduction email does not say a reply reaches Blueprint", () => {
    for (const entry of [site, company]) {
      expect(outboxSendIdentity(entry).replyTo).toBe(entry.replyTo);
      const html = brandedEmail({ subject: "Meet them", text: "Body.", footerNote: outboxFooterNote(entry) }).html;
      expect(html).not.toContain("Questions? Reply to this email");
      expect(html).toContain("not to Blueprint");
    }
  });
  it("every other email keeps the default line", () => {
    expect(outboxFooterNote(ordinary)).toBeUndefined();
    expect(brandedEmail({ subject: "s", text: "t", footerNote: outboxFooterNote(ordinary) }).html).toContain("Questions? Reply to this email");
  });
});
