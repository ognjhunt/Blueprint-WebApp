/**
 * Approved deployment companies that have not got in yet (audit, 2026-12-06): their set-up link, when it lapses, the
 * owner's "Send a new link", and one optional automatic reminder.
 *
 * - The set-up link is the one in the approval email (`accessApprovedEmail`): an account invitation made as the email is
 *   queued, working for `ACCOUNT_INVITATION_TTL_SECONDS` (7 days). When it was made is the queue time of the latest
 *   approval email for the current approval (its `robotTeamAccessNotice.revision`), read from the outbox.
 * - "Send a new link" queues the same approval email again, under its own key (one per minute, so a double press sends
 *   one), and records the send on the company's record (`linkSends`).
 * - The reminder is the same email again, once per approval, a day before its latest link lapses. It is off unless
 *   `BLUEPRINT_APPROVED_COMPANY_REMINDER=on`, and even then only for approvals made after
 *   `BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM` (an ISO date or time) or, without one, after the moment a pass first saw
 *   it on (stored once in `automationCursors/approved_company_reminder`). So turning it on never emails a company
 *   approved before; the owner presses "Send a new link" for those. It runs in the existing ops monitor pass
 *   (`betaOpsMonitor.ts`).
 *
 * Counts, ids and dates only in logs: never a name or an email.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { allDocsPaged } from "./pagedQuery";
import { CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { isApprovedNotYetIn } from "./goalCounts";
import { ACCOUNT_INVITATION_TTL_SECONDS } from "./request-review-auth";
import { ROBOT_TEAM_ACCESS_COLLECTION, type ApprovalLinkSend, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import type { AccessEmailNotification } from "./robotTeamAccessEmails";

const HOUR_MS = 60 * 60 * 1000;
/** How long the set-up link in the approval email works. */
export const APPROVAL_LINK_TTL_MS = ACCOUNT_INVITATION_TTL_SECONDS * 1000;
/** The reminder goes this long before the latest link lapses. */
export const REMINDER_BEFORE_LAPSE_MS = 24 * HOUR_MS;
/** The switch, and the optional date from which approvals are reminded. */
export const APPROVED_COMPANY_REMINDER_ENV = "BLUEPRINT_APPROVED_COMPANY_REMINDER";
export const APPROVED_COMPANY_REMINDER_FROM_ENV = "BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM";
const REMINDER_START_DOC = "approved_company_reminder";
const LINK_SENDS_KEPT = 20;
const APPROVED_KIND = "robot_team_access_approved";
/** Outbox states in which the email was not, and will not be, delivered. */
const UNDELIVERED = new Set(["cancelled", "failed", "review_required"]);

type Data = Record<string, any>;

/** On only when the switch is exactly `on` (any case, spaces ignored). */
export function approvedCompanyReminderEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env[APPROVED_COMPANY_REMINDER_ENV] ?? "").trim().toLowerCase() === "on";
}

/** The date given in the env, as an instant, or null when none or it does not read. */
export function reminderFromEnv(env: NodeJS.ProcessEnv = process.env): number | null {
  const raw = String(env[APPROVED_COMPANY_REMINDER_FROM_ENV] ?? "").trim();
  if (!raw) return null;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? at : null;
}

/** The latest time a set-up link was made for the current approval, from that approval's email rows in the outbox. */
export function latestLinkAtMs(record: Pick<RobotTeamAccessRecord, "decidedAtIso">, recordId: string, rows: ReadonlyArray<Data>): number | null {
  const revision = record.decidedAtIso;
  if (!revision) return null;
  let latest: number | null = null;
  for (const row of rows) {
    if (row?.kind !== APPROVED_KIND || UNDELIVERED.has(String(row.status))) continue;
    const notice = row.robotTeamAccessNotice;
    const forThisApproval = notice ? notice.revision === revision
      : typeof row.idempotencyKey === "string" && row.idempotencyKey === `${APPROVED_KIND}:${recordId}:${revision}`;
    if (!forThisApproval) continue;
    const at = Date.parse(String(row.createdAtIso ?? ""));
    if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
  }
  return latest;
}

/** What the owner's page says of an approved company's set-up link. */
export interface ApprovalLinkState {
  notYetIn: true;
  /** When the latest emailed set-up link was made, or null when it is not on record. */
  lastLinkAtIso: string | null;
  lapsesAtIso: string | null;
  lapsed: boolean | null;
}

export function approvalLinkState(record: RobotTeamAccessRecord, recordId: string, rows: ReadonlyArray<Data>, nowMs: number): ApprovalLinkState | null {
  if (!isApprovedNotYetIn(record)) return null;
  const at = latestLinkAtMs(record, recordId, rows);
  if (at === null) return { notYetIn: true, lastLinkAtIso: null, lapsesAtIso: null, lapsed: null };
  const lapses = at + APPROVAL_LINK_TTL_MS;
  return { notYetIn: true, lastLinkAtIso: new Date(at).toISOString(), lapsesAtIso: new Date(lapses).toISOString(), lapsed: lapses <= nowMs };
}

/**
 * The approval emails queued for one company, any approval: all of them, a page at a time, so the latest link (and the
 * reminder's timing, which trusts it) is never missed behind a page limit.
 */
export async function readApprovalEmailRows(recordId: string): Promise<Data[]> {
  if (!db) return [];
  const docs = await allDocsPaged(db.collection(CAPTURE_OUTBOX_COLLECTION).where("requestId", "==", `robot-team-access:${recordId}`) as never);
  return docs.map(doc => ({ idempotencyKey: doc.id, ...(doc.data() as Data) }));
}

export type FreshLinkResult =
  | { status: "queued"; send: ApprovalLinkSend; notification: AccessEmailNotification }
  | { status: "already_queued"; notification: AccessEmailNotification }
  | { status: "not_found" }
  | { status: "not_waiting" };

function appendSend(record: RobotTeamAccessRecord, send: ApprovalLinkSend): ApprovalLinkSend[] {
  return [...(Array.isArray(record.linkSends) ? record.linkSends : []), send].slice(-LINK_SENDS_KEPT);
}

/**
 * The owner's "Send a new link": the approval email again, with a fresh set-up link, to an approved company that has not
 * got in yet, recorded on its record with the time and who pressed it. A second press in the same minute sends nothing more.
 */
export async function sendFreshApprovalLink(params: { id: string; actor: string; nowMs?: number }): Promise<FreshLinkResult> {
  if (!db) throw new Error("firestore_unavailable");
  const store = db;
  const { prepareAccessEmail } = await import("./robotTeamAccessEmails");
  const nowMs = params.nowMs ?? Date.now();
  const atIso = new Date(nowMs).toISOString();
  const ref = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(params.id);
  return store.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { status: "not_found" } as const;
    const record = snap.data() as RobotTeamAccessRecord;
    if (!isApprovedNotYetIn(record) || !record.decidedAtIso || !record.decidedBy) return { status: "not_waiting" } as const;
    const notice = await prepareAccessEmail(tx, { kind: APPROVED_KIND, recordId: params.id, record, resendKey: `owner-${atIso.slice(0, 16)}` });
    if (!notice.created) return { status: "already_queued", notification: notice.notification } as const;
    const send: ApprovalLinkSend = { atIso, by: "owner", actor: params.actor, revision: record.decidedAtIso, outboxId: notice.notification.outboxId };
    tx.set(ref, { linkSends: appendSend(record, send) }, { merge: true });
    notice.write();
    return { status: "queued", send, notification: notice.notification } as const;
  });
}

/** When approvals start to be reminded: the env date, else the moment a pass first saw the switch on (stored once). */
async function reminderStartMs(nowMs: number, env: NodeJS.ProcessEnv): Promise<number | null> {
  const fromEnv = reminderFromEnv(env);
  if (fromEnv !== null) return fromEnv;
  if (String(env[APPROVED_COMPANY_REMINDER_FROM_ENV] ?? "").trim()) {
    logger.warn({ env: APPROVED_COMPANY_REMINDER_FROM_ENV }, "The approved-company reminder date does not read as a date; using the moment it was first on");
  }
  if (!db) return null;
  const ref = db.collection("automationCursors").doc(REMINDER_START_DOC);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const stored = Date.parse(String(snap.data()?.enabledAtIso ?? ""));
    if (snap.exists && Number.isFinite(stored)) return stored;
    tx.set(ref, { enabledAtIso: new Date(nowMs).toISOString() });
    return nowMs;
  });
}

/** Whether one record is owed its reminder now: approved after the start, never in, no reminder for this approval yet. */
export function reminderDue(record: RobotTeamAccessRecord, recordId: string, rows: ReadonlyArray<Data>, startMs: number, nowMs: number): boolean {
  if (!isApprovedNotYetIn(record) || (record.teamIds ?? []).length || record.termsAcceptedByUid) return false;
  const decided = Date.parse(String(record.decidedAtIso ?? ""));
  if (!Number.isFinite(decided) || decided <= startMs || !record.decidedBy) return false;
  if (record.approvalReminder?.revision === record.decidedAtIso) return false;
  const linkAt = latestLinkAtMs(record, recordId, rows) ?? decided;
  return nowMs >= linkAt + APPROVAL_LINK_TTL_MS - REMINDER_BEFORE_LAPSE_MS;
}

/**
 * One pass of the reminder: nothing at all while the switch is off. Each due company gets the approval email again with a
 * fresh link, once per approval: the marker on its record and the outbox key (`resend-<approval>-reminder`) each stop a
 * second one.
 */
export async function remindApprovedCompanies(options: { now?: () => number; env?: NodeJS.ProcessEnv } = {}):
  Promise<{ enabled: boolean; checked: number; reminded: number }> {
  const env = options.env ?? process.env;
  if (!approvedCompanyReminderEnabled(env) || !db) return { enabled: false, checked: 0, reminded: 0 };
  const store = db;
  const nowMs = (options.now ?? Date.now)();
  const startMs = await reminderStartMs(nowMs, env);
  if (startMs === null) return { enabled: true, checked: 0, reminded: 0 };
  // Every approved company, a page at a time: none past a page limit is left without its reminder.
  const approved = { docs: await allDocsPaged<FirebaseFirestore.QueryDocumentSnapshot>(
    store.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved") as never) };
  const { prepareAccessEmail } = await import("./robotTeamAccessEmails");
  let reminded = 0;
  for (const doc of approved.docs) {
    const record = doc.data() as RobotTeamAccessRecord;
    const decided = Date.parse(String(record.decidedAtIso ?? ""));
    // The cheap reads first: an older approval, or one already reminded, never reaches the outbox read.
    if (!Number.isFinite(decided) || decided <= startMs || record.approvalReminder?.revision === record.decidedAtIso) continue;
    try {
      const rows = await readApprovalEmailRows(doc.id);
      if (!reminderDue(record, doc.id, rows, startMs, nowMs)) continue;
      const sent = await store.runTransaction(async tx => {
        const snap = await tx.get(doc.ref);
        const current = snap.data() as RobotTeamAccessRecord | undefined;
        if (!current || !reminderDue(current, doc.id, rows, startMs, nowMs)) return false;
        const notice = await prepareAccessEmail(tx, { kind: APPROVED_KIND, recordId: doc.id, record: current, resendKey: "reminder" });
        const atIso = new Date(nowMs).toISOString();
        const marker = { revision: current.decidedAtIso!, sentAtIso: atIso, outboxId: notice.notification.outboxId };
        if (!notice.created) {
          // The reminder for this approval is already in the outbox: mark it, send nothing more.
          tx.set(doc.ref, { approvalReminder: marker }, { merge: true });
          return false;
        }
        const send: ApprovalLinkSend = { atIso, by: "reminder", actor: null, revision: current.decidedAtIso!, outboxId: notice.notification.outboxId };
        tx.set(doc.ref, { approvalReminder: marker, linkSends: appendSend(current, send) }, { merge: true });
        notice.write();
        return true;
      });
      if (sent) reminded += 1;
    } catch (error) {
      logger.warn({ err: error, id: doc.id }, "Could not send an approved company its reminder; the next pass tries again");
    }
  }
  return { enabled: true, checked: approved.docs.length, reminded };
}
