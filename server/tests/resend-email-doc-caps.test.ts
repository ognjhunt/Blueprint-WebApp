// @vitest-environment node
/**
 * `docs/runbooks/resend-email.md` states the daily caps on the owner's application emails and on a company's own
 * application emails in words. This reads those words and compares them with the exported constants, so the runbook
 * cannot drift from the code. (The runbook's "100 emails/day" is Resend's plan limit, not a number in this code.)
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { APPLICATION_EMAILS_DAILY_CAP, APPLICATION_EMAILS_PER_ADDRESS_DAILY } = await import("../utils/applicationReceipt");
const { OWNER_APPLICATION_EMAIL_DAILY_CAP } = await import("../utils/ownerApplicationNotice");
const { ACCESS_REMINDERS_PER_APPLICATION } = await import("../utils/accessApplicationReminder");

const DOC = "docs/runbooks/resend-email.md";
const text = fs.readFileSync(path.resolve(__dirname, "../..", DOC), "utf8").replace(/\s+/g, " ");
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50 };

/** The number the runbook writes in the first match of `pattern` (its first group), as a word or in digits. */
function stated(pattern: RegExp): number | null {
  const word = pattern.exec(text)?.[1]?.toLowerCase();
  if (!word) return null;
  return WORDS[word] ?? (/^\d+$/.test(word) ? Number(word) : null);
}

const FIX = `Change the number in ${DOC} or the constant, so they say the same.`;

describe("resend-email runbook caps", () => {
  it.each([
    ["reminders per application", /at most (\w+) reminders per application/, () => ACCESS_REMINDERS_PER_APPLICATION, "ACCESS_REMINDERS_PER_APPLICATION (server/utils/accessApplicationReminder.ts)"],
    ["owner's application emails a day", /at most (\w+) of these emails a UTC day/, () => OWNER_APPLICATION_EMAIL_DAILY_CAP, "OWNER_APPLICATION_EMAIL_DAILY_CAP (server/utils/ownerApplicationNotice.ts)"],
    ["a company's application emails a day to one address", /most (\w+) a UTC day to one address/, () => APPLICATION_EMAILS_PER_ADDRESS_DAILY, "APPLICATION_EMAILS_PER_ADDRESS_DAILY (server/utils/applicationReceipt.ts)"],
    ["a company's application emails a day in all", /a UTC day to one address and (\w+) in all/, () => APPLICATION_EMAILS_DAILY_CAP, "APPLICATION_EMAILS_DAILY_CAP (server/utils/applicationReceipt.ts)"],
  ] as const)("states the code's %s", (_what, pattern, value, constant) => {
    const number = stated(pattern);
    expect(number, `${DOC} no longer has a sentence matching ${pattern}. If the cap is still described, keep its wording so this test can read it, or update the pattern here.`).not.toBeNull();
    expect(number, `${DOC} says ${number}; ${constant} is ${value()}. ${FIX}`).toBe(value());
  });
});
