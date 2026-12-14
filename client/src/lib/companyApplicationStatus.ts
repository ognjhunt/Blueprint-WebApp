/**
 * A deployment company's own application page (owner, 2026-12-02): `/partners/application/:token`, reached only through
 * the private link emailed to the application's address (`server/utils/applicationReceipt.ts`). The unsigned form
 * answers every address the same way, so where an application stands is said only here, in plain words. No imports: the
 * server's view (`server/routes/company-application.ts`) is mirrored in `ApplicationStatusView`.
 */

export const APPLICATION_STATUS_PATH = "/partners/application";

export type ApplicationStatusView =
  | { state: "checking"; company: string; appliedAtIso: string }
  | { state: "waiting"; company: string; appliedAtIso: string }
  | { state: "approved"; company: string; decidedAtIso: string | null; setUpUrl: string | null }
  | { state: "declined"; company: string; decidedAtIso: string | null; note: string | null;
    application: { name: string; email: string; company: string; website: string } };

export const APPLICATION_STATUS_TITLE = "Your access request";
export const APPLICATION_CHECKING = "We're checking automatically.";
export const APPLICATION_CHECKING_NEXT = "Open this link again to see where it stands.";
export const APPLICATION_WAITING_NEXT = "We'll email you if your company is approved.";
export const APPLICATION_APPROVED = "Approved: set up your account.";
export const APPLICATION_SET_UP = "Set up your account";
export const APPLICATION_SIGN_IN_LEAD = "Already set up?";
export const APPLICATION_SIGN_IN_HREF = "/sign-in?next=%2Fcontact%2Frobot-team";
export const APPLICATION_NOTE_LEAD = "A note from Fullshift:";
export const APPLY_AGAIN = "Request access again";
export const APPLICATION_LINK_ENDED = "This link has expired or does not work.";
export const APPLICATION_LINK_ENDED_NEXT = "To get a new one, enter your email at the top of the sign-in page.";
export const APPLICATION_UNAVAILABLE = "Your request could not be loaded. Try again shortly.";

/** A day as the page says it ("December 2, 2026"); an unreadable time says so. */
export function applicationDay(iso: string | null | undefined): string {
  const at = Date.parse(String(iso ?? ""));
  return Number.isFinite(at) ? new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "an unknown date";
}

export const applicationWaitingLine = (appliedAtIso: string) => `Waiting for a person at Fullshift since ${applicationDay(appliedAtIso)}.`;
export const applicationDeclinedLine = (decidedAtIso: string | null) => `Not approved on ${applicationDay(decidedAtIso)}.`;

/** The server's answer, read as the page needs it; null for anything else. */
export function readApplicationStatusView(value: unknown): ApplicationStatusView | null {
  if (!value || typeof value !== "object") return null;
  const view = value as Record<string, unknown>;
  const text = (key: string) => (typeof view[key] === "string" ? view[key] as string : "");
  const orNull = (key: string) => (typeof view[key] === "string" ? view[key] as string : null);
  if (view.state === "checking" || view.state === "waiting") return { state: view.state, company: text("company"), appliedAtIso: text("appliedAtIso") };
  if (view.state === "approved") return { state: "approved", company: text("company"), decidedAtIso: orNull("decidedAtIso"), setUpUrl: orNull("setUpUrl") };
  if (view.state === "declined") {
    const application = (view.application && typeof view.application === "object" ? view.application : {}) as Record<string, unknown>;
    const field = (key: string) => (typeof application[key] === "string" ? application[key] as string : "");
    return { state: "declined", company: text("company"), decidedAtIso: orNull("decidedAtIso"), note: orNull("note"),
      application: { name: field("name"), email: field("email"), company: field("company"), website: field("website") } };
  }
  return null;
}
