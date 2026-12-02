/**
 * A deadline for the owner (owner, 2026-12-02): an application still waiting for a person is put in front of the owner
 * again each working day, from the working day after it applied, at most `ACCESS_REMINDERS_PER_APPLICATION` times. It
 * replaced the single reminder after three working days (owner, 2026-11-23).
 *
 * - A working day is Monday to Friday, UTC (public holidays are not counted out). Reminder n of an application is due
 *   once n working days have begun since the day it applied; a company that applies again starts again from 1.
 * - Once per application and reminder: the marker is a create-only doc in its own collection (`<record id>.<application
 *   key>.<n>`), as `alertOutboxRowsOnce` does it. A pass that missed a day sends the latest due reminder only.
 * - Two channels: the existing ops alert route (`sendRateLimitedOpsAlert`, the ops Slack) and, as a second channel, the
 *   owner's email through the outbox (`ownerApplicationNotice.ts`; outreach gap 1, 2026-11-27: with no Slack webhook the
 *   reminder reached nobody). Every application due on a pass goes in one message on each channel, each with its
 *   one-press "Approve" and "Decline" links (`companyApplicationLinks.ts`), so the owner's daily email ceiling is never
 *   used up by reminders. A marker is released for the next pass only when neither channel took it.
 * - Link-only: the approvals page, the one-press links and the check's reasons in words; never the applicant's name,
 *   email, company or website.
 */
import { createHash } from "node:crypto";
import { companyCheckReasonWords } from "../../client/src/lib/companyCheck";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { sendRateLimitedOpsAlert } from "./opsProcessAlerts";
import { applicationKey, appliedAgainLine, approvalsPageUrl, OWNER_DECISION_LINKS_LINE, queueOwnerReminderEmail,
  type OwnerApplicationEmailResult } from "./ownerApplicationNotice";
import { ownerDecisionUrls } from "./companyApplicationLinks";
import { lastDecline, ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";

/** At most this many reminders for one application (owner, 2026-12-02). */
export const ACCESS_REMINDERS_PER_APPLICATION = 10;
const REMINDER_COLLECTION = "opsAccessApplicationReminders";

const PAGE_SIZE = 200;
const MAX_PAGES = 50;
/** One Slack message names at most this many applications; the email names every one. */
const SLACK_LISTED = 10;

type Doc = { id: string; data: () => Record<string, unknown> | undefined };
type Page = { startAfter: (id: string) => Page; get: () => Promise<{ docs: Doc[] }> };
type Store = {
  collection: (name: string) => {
    where: (field: string, op: FirebaseFirestore.WhereFilterOp, value: unknown) => {
      orderBy: (field: string) => { limit: (n: number) => Page };
    };
    doc: (id: string) => {
      create: (data: Record<string, unknown>) => Promise<unknown>;
      delete: () => Promise<unknown>;
    };
  };
};

/** Every pending application, paged by document id so none past the first page is missed. */
async function pendingApplications(store: Store): Promise<Doc[]> {
  const all: Doc[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let query = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "applied").orderBy("__name__").limit(PAGE_SIZE);
    if (after) query = query.startAfter(after);
    const { docs } = await query.get();
    all.push(...docs);
    if (docs.length < PAGE_SIZE) return all;
    after = docs[docs.length - 1].id;
  }
  logger.warn({ pages: MAX_PAGES }, "Pending application scan stopped at its page bound");
  return all;
}

/** The time `days` working days (Monday to Friday, UTC; public holidays are not counted out) after `iso`. */
export function workingDaysAfter(iso: string, days: number): number | null {
  const start = Date.parse(iso);
  if (!Number.isFinite(start)) return null;
  const at = new Date(start);
  for (let counted = 0; counted < days;) {
    at.setUTCDate(at.getUTCDate() + 1);
    const weekday = at.getUTCDay();
    if (weekday !== 0 && weekday !== 6) counted += 1;
  }
  return at.getTime();
}

/**
 * How many working days (Monday to Friday, UTC) have begun after the day of `iso`, up to `nowMs`: 0 on the day it
 * applied and over a weekend after a Friday; 1 from the next working day. Null for a time that does not read.
 */
export function workingDaysBegunSince(iso: string, nowMs: number): number | null {
  const start = Date.parse(iso);
  if (!Number.isFinite(start)) return null;
  const day = new Date(start);
  day.setUTCHours(0, 0, 0, 0);
  let begun = 0;
  for (let guard = 0; guard < 400; guard += 1) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getTime() > nowMs) break;
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) begun += 1;
  }
  return begun;
}

/** The reminder this application is due now (1 to 10), or null: not yet, or all ten were due. */
export function dueReminder(appliedAtIso: string, nowMs: number): number | null {
  const begun = workingDaysBegunSince(appliedAtIso, nowMs);
  return begun !== null && begun >= 1 && begun <= ACCESS_REMINDERS_PER_APPLICATION ? begun : null;
}

const reminderMarkerId = (recordId: string, appliedAtIso: string, reminder: number) =>
  `${recordId}.${applicationKey(appliedAtIso)}.${reminder}`;

type Due = { id: string; record: Partial<RobotTeamAccessRecord>; reminder: number };

/** One application's lines in the reminder: how long it waited, why, and its one-press links. */
function reminderLines(due: Due): string[] {
  const applied = Date.parse(String(due.record.appliedAtIso ?? ""));
  const since = Number.isFinite(applied)
    ? new Date(applied).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "an unknown date";
  const reasons = Array.isArray(due.record.companyCheck?.reasons) ? due.record.companyCheck!.reasons.map(companyCheckReasonWords).join(" ") : "";
  const declined = lastDecline(due.record);
  // A record id that is not an application's own (never written by the form) gets no one-press links.
  const links = /^[a-f0-9]{64}$/.test(due.id) ? ownerDecisionUrls(due.id, due.record) : null;
  return [`Waiting since ${since} (reminder ${due.reminder} of at most ${ACCESS_REMINDERS_PER_APPLICATION}).`,
    ...(declined ? [appliedAgainLine(declined.decidedAtIso)] : []), ...(reasons ? [reasons] : []),
    ...(links ? [`Approve: ${links.approve}`, `Decline: ${links.decline}`] : []), `See it: ${approvalsPageUrl(due.id)}`];
}

export async function remindWaitingAccessApplications(options: {
  store?: Store | null;
  now?: () => number;
  alert?: (key: string, message: string) => Promise<unknown>;
  /** Queues the owner's one email for the applications due on this pass; "queued" or "already_queued" means it took them. */
  email?: (recordIds: string[], lines: string[], nowMs: number) => Promise<OwnerApplicationEmailResult>;
} = {}): Promise<{ waiting: number; reminded: number; emailed: number }> {
  const store = options.store === undefined ? (dbAdmin as unknown as Store | null) : options.store;
  if (!store) return { waiting: 0, reminded: 0, emailed: 0 };
  const nowMs = (options.now || Date.now)();
  const docs = await pendingApplications(store);
  const waiting: Due[] = [];
  for (const doc of docs) {
    const record = (doc.data() ?? {}) as Partial<RobotTeamAccessRecord>;
    const reminder = dueReminder(String(record.appliedAtIso ?? ""), nowMs);
    if (reminder !== null) waiting.push({ id: doc.id, record, reminder });
  }
  const fresh: Due[] = [];
  for (const due of waiting) {
    try {
      await store.collection(REMINDER_COLLECTION).doc(reminderMarkerId(due.id, String(due.record.appliedAtIso ?? ""), due.reminder)).create({
        application_id: due.id, applied_at_iso: String(due.record.appliedAtIso ?? ""), reminder: due.reminder,
        reminded_at_iso: new Date(nowMs).toISOString() });
      fresh.push(due);
    } catch (error) {
      const code = (error as { code?: unknown })?.code;
      if (code === 6 || code === "already-exists" || code === "ALREADY_EXISTS") continue;
      logger.warn({ err: error, id: due.id }, "Could not record an application reminder marker");
    }
  }
  if (!fresh.length) return { waiting: waiting.length, reminded: 0, emailed: 0 };
  const blocks = fresh.map(reminderLines);
  const listed = blocks.slice(0, SLACK_LISTED).map(lines => `- ${lines.join(" ")}`);
  const more = fresh.length > SLACK_LISTED ? [`- …and ${fresh.length - SLACK_LISTED} more: ${approvalsPageUrl()}`] : [];
  const text = [`:hourglass: Blueprint: ${fresh.length} deployment company application(s) still waiting for you. Approve or decline:`,
    ...listed, ...more].join("\n");
  const emailLines = [`${fresh.length === 1 ? "A deployment company application is" : `${fresh.length} deployment company applications are`} `
    + "still waiting for you.", "", ...blocks.flatMap(lines => [...lines, ""]), OWNER_DECISION_LINKS_LINE, "", "All applications:"];
  const email = options.email || ((recordIds: string[], lines: string[], at: number) => queueOwnerReminderEmail({ recordIds,
    day: new Date(at).toISOString().slice(0, 10),
    subject: `Blueprint: ${recordIds.length === 1 ? "a deployment company application is" : `${recordIds.length} deployment company applications are`} waiting for you`,
    lines }));
  const [result, emailed] = await Promise.all([
    Promise.resolve((options.alert || sendRateLimitedOpsAlert)(`robot_team_access_waiting:${digestOf(fresh)}`, text)).catch(() => ({ sent: false })),
    Promise.resolve(email(fresh.map(due => due.id), emailLines, nowMs)).catch(() => "not_queued" as const),
  ]);
  const slackSent = Boolean((result as { sent?: unknown } | undefined)?.sent);
  // "capped": today's ceiling on the owner's emails took it out (`ownerApplicationNotice.ts`): not emailed.
  const emailTook = emailed === "queued" || emailed === "already_queued";
  const untold = slackSent || emailTook ? [] : fresh;
  // Neither channel took these: release their markers so the next monitor pass tries again.
  await Promise.all(untold.map((due) => store.collection(REMINDER_COLLECTION)
    .doc(reminderMarkerId(due.id, String(due.record.appliedAtIso ?? ""), due.reminder)).delete().catch((error: unknown) => {
      logger.warn({ err: error, id: due.id }, "Could not release an undelivered application reminder marker");
    })));
  return { waiting: waiting.length, reminded: fresh.length - untold.length, emailed: emailTook ? fresh.length : 0 };
}

/** One key per set of reminders, so the rate-limited alert route never folds two days' reminders into one. */
function digestOf(due: Due[]): string {
  return createHash("sha256").update(due.map(item => `${item.id}.${item.reminder}`).sort().join(",")).digest("hex").slice(0, 16);
}
