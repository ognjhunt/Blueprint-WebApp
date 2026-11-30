// @vitest-environment node
/**
 * Finding J-29 (owner, 2026-11-29): the site's reply reminder said the company asked "three days ago", but it goes when
 * the reminder sweep reaches the question and the site's page can show it, which can be later. It names the day the
 * question was asked instead, and claims no time when that day cannot be read. OFFLINE: the copy alone.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const URL = "https://tryblueprint.io/capture-upload/owner-token.signed";

describe("the site's reply reminder", () => {
  it("names the day the question was asked, never a count of days", async () => {
    const { siteReplyReminderCopy } = await import("../utils/siteReplyReminders");
    const { body } = siteReplyReminderCopy(URL, "2026-11-26T15:00:00.000Z");
    expect(body).toMatch(/^A deployment company asked a question about your job on November 26 and is waiting for your reply\. /);
    expect(body).not.toMatch(/days? ago/);
  });

  it("claims no time when the day cannot be read", async () => {
    const { siteReplyReminderCopy } = await import("../utils/siteReplyReminders");
    for (const asked of [undefined, "", "not a date"]) {
      const { body } = siteReplyReminderCopy(URL, asked);
      expect(body).toMatch(/^A deployment company asked a question about your job and is waiting for your reply\. /);
    }
  });
});
