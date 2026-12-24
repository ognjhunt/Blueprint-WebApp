/**
 * The applicant's receipt and status link (owner, 2026-12-02, reversing 2026-11-19's "no receipt by email"). The
 * application form is unsigned, so the page answers every address the same way and never says whether an address
 * applied, was approved or was declined. What an applicant can see of its application goes through its inbox instead:
 *
 * - Every application (`routes/robot-team-access.ts`, after the answer): a waiting or declined record's address gets
 *   one email with its private status link (`companyApplicationLinks.ts`: signed, 30 days, `/partners/application/:token`);
 *   an approved company's address gets its sign-in link instead (`requestCompanySignInLink`, one per five minutes), so a
 *   stranger who types an approved company's address learns nothing and changes nothing. Only the inbox sees which.
 * - The sign-in page's one box (`emailMeALink.ts`): an address with a waiting or declined application gets the same
 *   status email; an approved company's address already gets its sign-in link there.
 * - Limits: at most `APPLICATION_EMAILS_PER_ADDRESS_DAILY` of these emails to one mailbox a UTC day (grouped as one inbox
 *   receives them, `mailboxSubject`), and `APPLICATION_EMAILS_DAILY_CAP` in all, both durable and fail-closed, so the
 *   form cannot flood an inbox or use the day's email plan. They sit behind the route's own limits (five asks a minute
 *   and twenty applications a day from one network). Counted only when an email is about to be queued, and given back
 *   when none was.
 * - Nothing logs the address or what it holds.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { mailboxSubject } from "./betaAbuseCaps";
import { deliverOutboxRow, enqueueOutbox } from "./captureOutbox";
import { applicationStatusUrl } from "./companyApplicationLinks";
import { requestCompanySignInLink } from "./companySignInLink";
import { adjustDailyCap, consumeDailyCaps } from "./durableDailyCaps";
import { EMAIL_SIGN_OFF, emailGreeting } from "./emailLayout";
import { trackBackgroundWork } from "./gracefulShutdown";
import { accessRecordId, normalizeAccessEmail, ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";

/** These emails to one mailbox in a UTC day, however they were asked for. */
export const APPLICATION_EMAILS_PER_ADDRESS_DAILY = 3;
/** These emails in all in a UTC day: a share of the email plan's 100 (docs/runbooks/resend-email.md). */
export const APPLICATION_EMAILS_DAILY_CAP = 30;
export const APPLICATION_STATUS_EMAIL_KIND = "robot_team_application_status" as const;
export const APPLICATION_STATUS_EMAIL_SUBJECT = "Your request for access to jobs on Fullshift";
export const APPLICATION_SAVED_EMAIL_LINE = "Your request for access to jobs on Fullshift is saved.";
export const APPLICATION_ASKED_EMAIL_LINE = "Here is the link to your request for access to jobs on Fullshift.";
export const APPLICATION_LINK_EMAIL_LINE = "The link works for 30 days and opens your request without a password, so please don't "
  + "forward it. If you did not ask for it, you can ignore this email.";

/** The status email: one line, the private link, and what the link is. Nothing of the decision itself. */
export function applicationStatusEmail(record: Pick<RobotTeamAccessRecord, "name">, url: string, reason: "applied" | "asked") {
  return {
    subject: APPLICATION_STATUS_EMAIL_SUBJECT,
    body: [emailGreeting(String(record.name ?? "").trim().split(/\s+/)[0] || null), "",
      reason === "applied" ? APPLICATION_SAVED_EMAIL_LINE : APPLICATION_ASKED_EMAIL_LINE, "",
      "See where it stands:", url, "", APPLICATION_LINK_EMAIL_LINE, "", EMAIL_SIGN_OFF].join("\n"),
  };
}

const inFlight = new Set<Promise<void>>();
/** Tests only: wait for the emails asked for so far to be queued or dropped. */
export async function settleApplicationEmailsForTests(): Promise<void> { await Promise.all([...inFlight]); }

/**
 * After the asker was answered: email the address what its application holds, within the limits. `applied`: from the
 * application form; `asked`: from the sign-in page's one box. Never throws.
 */
export function emailApplicationLinkSoon(input: { email: string; reason: "applied" | "asked" }, nowMs = Date.now()): void {
  const work = emailApplicationLink(input, nowMs).catch(() => {
    logger.warn({ event: "application_link_email_failed" }, "An application's link could not be emailed");
  });
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
}

async function emailApplicationLink(input: { email: string; reason: "applied" | "asked" }, nowMs: number): Promise<void> {
  if (!db) return;
  const address = normalizeAccessEmail(input.email);
  const recordId = accessRecordId(address);
  const record = (await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId).get()).data() as RobotTeamAccessRecord | undefined;
  if (!record || typeof record.email !== "string" || normalizeAccessEmail(record.email) !== address) return;
  const approved = record.status === "approved";
  // The sign-in page's box already sends an approved company its sign-in link (`emailMeALink.ts`).
  if (approved && input.reason === "asked") return;
  if (!approved && record.status !== "applied" && record.status !== "declined") return;
  const giveBack = await takeApplicationEmail(address, nowMs);
  if (!giveBack) return;
  if (approved) {
    // Its own way in, as the sign-in page sends it (one per five minutes); the record is not touched.
    await requestCompanySignInLink(address, nowMs);
    return;
  }
  const message = applicationStatusEmail(record, applicationStatusUrl(recordId), input.reason);
  const rowKey = `${APPLICATION_STATUS_EMAIL_KIND}:${recordId}:${nowMs}`;
  const { enqueued } = await enqueueOutbox({ idempotencyKey: rowKey,
    requestId: `robot-team-access:${recordId}`, kind: APPLICATION_STATUS_EMAIL_KIND, to: address, subject: message.subject,
    body: message.body, replyTo: "hello@tryblueprint.io" });
  if (!enqueued) await giveBack();
  else void trackBackgroundWork(deliverOutboxRow(rowKey)).catch(() => undefined);
}

/** Take one of today's emails for this mailbox and in all; null when either is used up or the count cannot be read. */
async function takeApplicationEmail(address: string, nowMs: number): Promise<(() => Promise<void>) | null> {
  const now = () => new Date(nowMs);
  const mailbox = mailboxSubject(address);
  const decision = await consumeDailyCaps({ scope: "company_application_email", failClosed: true, caps: [
    { name: "company_application_email", limit: APPLICATION_EMAILS_DAILY_CAP },
    { name: "company_application_email_address", limit: APPLICATION_EMAILS_PER_ADDRESS_DAILY, subject: mailbox },
  ] }, { now });
  if (!decision.allowed) return null;
  return async () => {
    await Promise.all([
      adjustDailyCap({ name: "company_application_email", day: decision.day, delta: -1 }, { now }),
      adjustDailyCap({ name: "company_application_email_address", day: decision.day, subject: mailbox, delta: -1 }, { now }),
    ]).catch(() => undefined);
  };
}
