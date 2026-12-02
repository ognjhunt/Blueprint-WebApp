/**
 * The owner's email about a deployment company application (outreach gap 1, 2026-11-27): the second channel beside the
 * Slack bell, so a waiting application is never known by Slack alone. With no Slack webhook set the bell reached nobody
 * (`slack.ts`) and the reminder was dropped on every pass (`accessApplicationReminder.ts`).
 *
 * - Two notices: the new-application notice (after the automatic check, or the plain bell for a technology partner;
 *   again when a declined company applies again) and the working-day reminder, one email listing every application whose
 *   reminder is due on that pass.
 * - One press from the email (owner, 2026-12-02): each waiting application carries "Approve" and "Decline" links
 *   (`companyApplicationLinks.ts`), each opening a page that shows the application and decides only when its button is
 *   pressed.
 * - At most one email per application per notice: the outbox row's id is the notice and the application's record id
 *   (with the application's date when it applied again), created only if absent (`captureOutbox.ts`); a reminder's id is
 *   its day and the applications it names. The outbox sends it through Resend (docs/runbooks/resend-email.md).
 * - Only to the ops address every ops alert already uses (`opsNoticeRecipient`: `CONTACT_TO`, else ops@tryblueprint.io).
 * - Link-only, like the bell: the approvals page, the one-press links and the check's reasons in words. No applicant
 *   name, email, company or website goes in it; the decision page and the approvals page show those.
 * - Never a gate: it is queued after the application is saved and checked, and a failure to queue it is logged and
 *   changes nothing about the application.
 * - A durable daily ceiling (review, 2026-11-27): these emails share the email plan that sites' and companies' emails
 *   use (docs/runbooks/resend-email.md: 100 a day), and the public form has no global cap, so a burst of junk
 *   applications could otherwise use the day's email. At most `OWNER_APPLICATION_EMAIL_DAILY_CAP` rows a UTC day, both
 *   notices together (`durableDailyCaps.ts`, counted once per row id); the last one says no more will be emailed today
 *   and links the approvals page. Past the ceiling nothing is queued ("capped"): the Slack bell still rings, and a
 *   reminder whose marker no channel took is released and tried on a later pass. A day's reminders are one email, so
 *   however many applications wait, the reminder takes one row of the ceiling.
 */
import { createHash } from "node:crypto";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { adjustDailyCap, consumeDailyCaps, readDailyCapUsage, type DailyCapOptions } from "./durableDailyCaps";
import { appBaseUrl, opsNoticeRecipient } from "./intakeOpsNotice";

export type OwnerApplicationNotice = "new_application" | "waiting_reminder";
export const OWNER_APPLICATION_EMAIL_KIND = "ops_access_application" as const;
/** The owner's application emails a UTC day, both notices together: a tenth of the plan's 100, the rest for customers. */
export const OWNER_APPLICATION_EMAIL_DAILY_CAP = 10;
export const OWNER_APPLICATION_EMAIL_CAP_NAME = "ops_access_application_email";
/** Added to the day's last owner email, above its link. */
export const OWNER_APPLICATION_EMAIL_LAST_LINES = [
  `This is the last of these emails today: Blueprint sends at most ${OWNER_APPLICATION_EMAIL_DAILY_CAP} a day, so email stays free for sites and companies.`,
  "More applications or reminders may be waiting and will not be emailed today. Open the approvals page to see them all:",
];
/** Under the one-press links: what they do and how long they work. */
export const OWNER_DECISION_LINKS_LINE = "Each link opens a page that shows the application; nothing is decided until you press its button. "
  + "The links work for 14 days, while the application stays as it is.";

type Store = { collection: (name: string) => { doc: (id: string) => { create: (data: object) => Promise<unknown> } } };

export function ownerApplicationEmailId(notice: OwnerApplicationNotice, recordId: string, occurrence?: string) {
  return `${OWNER_APPLICATION_EMAIL_KIND}:${notice}:${recordId}${occurrence ? `:${occurrence}` : ""}`;
}

export function approvalsPageUrl(recordId?: string) {
  return `${appBaseUrl()}/admin/robot-team-access${recordId ? `?application=${recordId}` : ""}`;
}

/** A short key for one application of a record: its application date. A company that applies again gets a new one. */
export function applicationKey(appliedAtIso: unknown): string {
  return createHash("sha256").update(String(appliedAtIso ?? "")).digest("hex").slice(0, 12);
}

export type OwnerApplicationEmailResult = "queued" | "already_queued" | "not_queued" | "capped";

/** Queue one owner email row under the day's ceiling, created only if absent. */
async function queueOwnerRow(options: { id: string; requestId: string; subject: string; lines: string[]; link: string;
  store?: Store | null; caps?: DailyCapOptions }): Promise<OwnerApplicationEmailResult> {
  const store = options.store === undefined ? (dbAdmin as unknown as Store | null) : options.store;
  if (!store) return "not_queued";
  const id = options.id;
  // Counted once per row id a day. Not fail-closed: if the counter's store fails, the in-process counter still bounds
  // a burst, and the owner's notice is not lost to a counter.
  const cap = { name: OWNER_APPLICATION_EMAIL_CAP_NAME, limit: OWNER_APPLICATION_EMAIL_DAILY_CAP };
  const decision = await consumeDailyCaps({ scope: OWNER_APPLICATION_EMAIL_CAP_NAME, caps: [cap], idempotencyKey: id,
    failClosed: false }, options.caps).catch((error: unknown) => {
    logger.warn({ err: error, id }, "Could not count the owner's application email; queuing it");
    return null;
  });
  if (decision && !decision.allowed) {
    logger.info({ id, reason: decision.reason }, "Owner's application email not queued: today's ceiling is reached");
    return "capped";
  }
  const usage = decision?.counted ? await readDailyCapUsage({ name: cap.name }, options.caps).catch(() => null) : null;
  const last = usage !== null && usage.used >= OWNER_APPLICATION_EMAIL_DAILY_CAP;
  const tail = last ? ["", ...OWNER_APPLICATION_EMAIL_LAST_LINES, approvalsPageUrl()] : [];
  try {
    await store.collection(CAPTURE_OUTBOX_COLLECTION).doc(id).create(buildOutboxEntry({ idempotencyKey: id,
      requestId: options.requestId, kind: OWNER_APPLICATION_EMAIL_KIND, to: opsNoticeRecipient(),
      subject: options.subject, body: [...options.lines, "", options.link, ...tail].join("\n") }));
    return "queued";
  } catch (error) {
    // Nothing was queued now: give back today's unit, so the ceiling counts emails, not attempts.
    if (decision?.counted) await adjustDailyCap({ name: cap.name, day: decision.day, delta: -1 }, options.caps).catch(() => false);
    const code = (error as { code?: unknown })?.code;
    if (code === 6 || code === "already-exists" || code === "ALREADY_EXISTS") return "already_queued";
    logger.warn({ err: error, id }, "Could not queue the owner's application email");
    return "not_queued";
  }
}

/**
 * Queue the owner's email for one application and notice. "queued": a row was created now; "already_queued": one exists
 * from before (the once-per-notice rule); "capped": today's ceiling is reached, nothing queued; "not_queued": no store,
 * or the write failed (logged). `occurrence` names a later application of the same record (it applied again).
 */
export async function queueOwnerApplicationEmail(options: {
  recordId: string;
  notice: OwnerApplicationNotice;
  subject: string;
  lines: string[];
  occurrence?: string;
  store?: Store | null;
  caps?: DailyCapOptions;
}): Promise<OwnerApplicationEmailResult> {
  if (!/^[a-f0-9]{64}$/.test(options.recordId)) return "not_queued";
  return queueOwnerRow({ id: ownerApplicationEmailId(options.notice, options.recordId, options.occurrence),
    requestId: `ops-access-application:${options.recordId}`, subject: options.subject, lines: options.lines,
    link: approvalsPageUrl(options.recordId), store: options.store, caps: options.caps });
}

/** The day's reminder: one email for every application whose reminder this pass found due. */
export async function queueOwnerReminderEmail(options: {
  recordIds: string[];
  day: string;
  subject: string;
  lines: string[];
  store?: Store | null;
  caps?: DailyCapOptions;
}): Promise<OwnerApplicationEmailResult> {
  const ids = [...options.recordIds].sort();
  if (!ids.length || ids.some(id => !/^[a-f0-9]{64}$/.test(id))) return "not_queued";
  const digest = createHash("sha256").update(ids.join(",")).digest("hex").slice(0, 16);
  return queueOwnerRow({ id: `${OWNER_APPLICATION_EMAIL_KIND}:waiting_reminder:${options.day}:${digest}`,
    requestId: "ops-access-application:reminders", subject: options.subject, lines: options.lines, link: approvalsPageUrl(),
    store: options.store, caps: options.caps });
}

/** The two one-press links, as the owner's email and bell show them. */
export function ownerDecisionLines(links: { approve: string; decline: string }): string[] {
  return ["Approve with one press:", links.approve, "", "Decline with one press:", links.decline, "", OWNER_DECISION_LINKS_LINE];
}

/** "Applied again; declined on <date>.", for an application whose company was declined before. */
export function appliedAgainLine(declinedAtIso: string | null | undefined): string {
  const at = Date.parse(String(declinedAtIso ?? ""));
  return Number.isFinite(at)
    ? `Applied again; declined on ${new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}.`
    : "Applied again; declined before.";
}

/** What the new-application notice says of an application waiting for the owner: its links, and whether it applied again. */
export type WaitingApplication = { links: { approve: string; decline: string }; declinedBeforeAtIso?: string | null; appliedAgain?: boolean };

/** The new-application notice, in the bell's words without its emoji. */
export async function queueOwnerNewApplicationEmail(options: {
  recordId: string;
  check?: { outcome: "approved" | "needs_owner"; reasons: string[]; domainTie?: string };
  /** The application while it waits for the owner: its one-press links. Absent once approved. */
  waiting?: WaitingApplication;
  /** A later application of the same record (it applied again): its own notice. */
  occurrence?: string;
}): Promise<OwnerApplicationEmailResult> {
  const { companyCheckReasonWords, companyCheckApprovedWhy } = await import("../../client/src/lib/companyCheck");
  const why = options.check?.reasons.length ? options.check.reasons.map(companyCheckReasonWords).join(" ") : "";
  const approved = options.check?.outcome === "approved";
  const again = options.waiting?.appliedAgain ? [appliedAgainLine(options.waiting.declinedBeforeAtIso)] : [];
  const subject = approved ? "Blueprint: a deployment company was approved automatically"
    : "Blueprint: a deployment company applied and needs you";
  const lines = approved
    ? [`A deployment company was approved automatically: ${companyCheckApprovedWhy(options.check?.domainTie)}.`, "", "See it:"]
    : [options.check ? "A deployment company applied and needs you." : "A deployment company applied.", ...again, ...(why ? ["", why] : []),
      ...(options.waiting ? ["", ...ownerDecisionLines(options.waiting.links)] : []), "", "See it on the approvals page:"];
  return queueOwnerApplicationEmail({ recordId: options.recordId, notice: "new_application", subject, lines,
    ...(options.occurrence ? { occurrence: options.occurrence } : {}) });
}

/**
 * The new-application notice on both channels: the Slack bell and the owner's email. Returns the bell's result, as
 * the bell alone did; the email is queued whether or not the bell was sent, and neither can throw. While the
 * application waits, both carry its one-press "Approve" and "Decline" links.
 */
export async function notifyOwnerOfApplication(options: {
  email: string;
  autoApproved?: boolean;
  check?: { outcome: "approved" | "needs_owner"; reasons: string[]; domainTie?: string };
}): Promise<{ sent: boolean; error?: unknown }> {
  const { notifySlackRobotTeamAccessApplication } = await import("./slack");
  // The same id as accessRecordId(): the application's record id, not the email.
  const recordId = createHash("sha256").update(options.email.trim().toLowerCase()).digest("hex");
  const waiting = await waitingApplication(recordId).catch(() => null);
  const occurrence = waiting?.appliedAgain ? waiting.occurrence : undefined;
  const [bell] = await Promise.all([
    notifySlackRobotTeamAccessApplication({ ...options, ...(waiting ? { decide: waiting.links,
      ...(waiting.appliedAgain ? { appliedAgain: appliedAgainLine(waiting.declinedBeforeAtIso) } : {}) } : {}) })
      .catch((error: unknown) => ({ sent: false, error })),
    queueOwnerNewApplicationEmail({ recordId, ...(options.check ? { check: options.check } : {}),
      ...(waiting ? { waiting } : {}), ...(occurrence ? { occurrence } : {}) }).catch(() => "not_queued" as const),
  ]);
  return bell;
}

/** The record while it waits for the owner: its one-press links, and its earlier decline when it applied again. */
async function waitingApplication(recordId: string): Promise<(WaitingApplication & { occurrence: string }) | null> {
  const store = dbAdmin;
  if (!store) return null;
  const record = (await store.collection("robotTeamAccess").doc(recordId).get()).data() as
    import("./robotTeamEarlyAccess").RobotTeamAccessRecord | undefined;
  if (!record || record.status !== "applied") return null;
  const [{ ownerDecisionUrls }, { lastDecline }] = await Promise.all([import("./companyApplicationLinks"), import("./robotTeamEarlyAccess")]);
  const declined = lastDecline(record);
  return { links: ownerDecisionUrls(recordId, record), appliedAgain: Boolean(declined), declinedBeforeAtIso: declined?.decidedAtIso ?? null,
    occurrence: applicationKey(record.appliedAtIso) };
}
