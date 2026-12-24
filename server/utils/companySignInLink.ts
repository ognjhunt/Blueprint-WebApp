/**
 * "Email me a sign-in link" for a deployment company (owner, 2026-11-23): no password needed.
 *
 * - Asked for on the sign-in page with an email address. The answer is the same whether or not the address is known.
 * - Sent only to an address whose access record is approved, through the existing outbox, at most one per address
 *   every five minutes (a repeat inside that window adds nothing while the earlier link is unused; once it is used, a
 *   repeat sends a new one, so each extra email takes a link spent from that inbox).
 * - The link is a signed token (`createAccountSignInToken`): 15 minutes, bound to the approved record and its decision
 *   revision, and spent on first use (a create-only marker per token id). A withdrawn or re-decided approval ends it.
 * - Asked for with a job to return to (the sign-in page's `next`, or a job page), the link names that job, so it opens
 *   it on any device (C-3, X-21, owner-approved 2026-11-30).
 * - "Email me a new sign-in link" on a used or expired emailed link (C-3, X-21): the new link goes to the address the old
 *   one was made for, never one the press names, with the same answer and under the same limit as one asked for by email.
 * - Redeeming it signs that address's account in with a Firebase custom token, the helper the invitation already uses.
 *   A verified account with a password or Google keeps them; an unverified account loses its password (it may not be
 *   the inbox owner's); an address with no account yet gets one, with no password.
 */
import { authAdmin, dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { companyJobReturnPath } from "../../client/src/lib/authReturnPath";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION, deliverOutboxRow } from "./captureOutbox";
import { trackBackgroundWork } from "./gracefulShutdown";
import { EMAIL_SIGN_OFF, emailGreeting } from "./emailLayout";
import { createAccountSignInToken, readAccountSignInTokenForRenewal, verifyAccountSignInToken } from "./request-review-auth";
import { accessRecordId, normalizeAccessEmail, ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { appOrigin } from "./appOrigin";

const SIGN_IN_LINK_USES = "companySignInLinkUses";
const RESEND_WINDOW_MS = 5 * 60 * 1000;

export class CompanySignInLinkError extends Error {
  constructor(public status: number, message: string, public code = "sign_in_link_invalid") { super(message); }
}
const refuse = () => {
  throw new CompanySignInLinkError(403, "This sign-in link no longer works. Ask for a new one on this page.");
};

function approved(record: RobotTeamAccessRecord | undefined): record is RobotTeamAccessRecord {
  return Boolean(record && record.status === "approved" && record.decidedBy && record.decidedAtIso
    && typeof record.email === "string");
}

export const SIGN_IN_LINK_EMAIL_SUBJECT = "Your Fullshift sign-in link";

export function signInLinkEmail(record: RobotTeamAccessRecord, token: string) {
  return {
    subject: SIGN_IN_LINK_EMAIL_SUBJECT,
    body: [
      emailGreeting(record.name?.trim().split(/\s+/)[0] || null),
      "",
      "Use this link to sign in to Fullshift:",
      `${appOrigin()}/sign-in?link=${encodeURIComponent(token)}`,
      "",
      "It works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.",
      "",
      EMAIL_SIGN_OFF,
    ].join("\n"),
  };
}

/** The job a return path names (`/jobs/<id>`), for the link to open; null for any other path. */
export function signInLinkJobOf(next: string | null | undefined): string | null {
  const path = companyJobReturnPath(next ?? null);
  return path ? path.slice("/jobs/".length) : null;
}

/**
 * Queue a sign-in link if `email` is an approved company's address. Says nothing about whether it is. With `job`, the
 * link opens that job. One unused link per address in each five minutes, whatever job it was asked from.
 */
export async function requestCompanySignInLink(email: string, nowMs = Date.now(), options: { job?: string | null } = {}): Promise<void> {
  if (!db) throw new Error("firestore_unavailable");
  const store = db;
  const address = normalizeAccessEmail(email);
  const recordId = accessRecordId(address);
  const recordRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId);
  const slot = Math.floor(nowMs / RESEND_WINDOW_MS);
  const queued = await store.runTransaction<string | null>(async (tx) => {
    const record = (await tx.get(recordRef)).data() as RobotTeamAccessRecord | undefined;
    if (!approved(record) || normalizeAccessEmail(record.email) !== address) return null;
    // The slot's row, or the next one after it whose link is spent. The row keeps its link's id: a sent row has no body.
    let outboxId = `robot_team_sign_in_link:${recordId}:${slot}`;
    let outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(outboxId);
    for (let row = await tx.get(outboxRef); row.exists; row = await tx.get(outboxRef)) {
      const linkId = row.data()?.linkId;
      if (typeof linkId !== "string" || !(await tx.get(store.collection(SIGN_IN_LINK_USES).doc(linkId))).exists) return null;
      outboxId = `${outboxId}:${linkId}`;
      outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(outboxId);
    }
    const token = createAccountSignInToken({ email: address, sourceId: recordId, revision: record.decidedAtIso!,
      ...(options.job ? { job: options.job } : {}) });
    const message = signInLinkEmail(record, token);
    tx.create(outboxRef, { ...buildOutboxEntry({ idempotencyKey: outboxId, requestId: `robot-team-access:${recordId}`,
      kind: "robot_team_sign_in_link", to: address, subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io" }),
      linkId: verifyAccountSignInToken(token)!.jti });
    return outboxId;
  });
  // Sent now, not on the next pump pass. Not awaited: the answer takes the same time whether the address is known.
  if (queued) void trackBackgroundWork(deliverOutboxRow(queued)).catch(() => undefined);
}

/**
 * "Email me a new sign-in link" on an emailed link that was used or has expired (C-3, X-21): a fresh link for the address
 * the old one was made for, if it is still an approved company's, through `requestCompanySignInLink` (the same limit and
 * the same silence). Nothing for a link we did not make. The new link opens `job`, else the old link's job.
 */
export async function requestCompanySignInLinkAgain(link: string, nowMs = Date.now(), options: { job?: string | null } = {}): Promise<void> {
  const payload = readAccountSignInTokenForRenewal(link);
  if (!payload) return;
  const address = normalizeAccessEmail(payload.email);
  if (accessRecordId(address) !== payload.sourceId) return;
  await requestCompanySignInLink(address, nowMs, { job: options.job ?? payload.job ?? null });
}

/** Spend the link and return a custom token for its address's account, creating one with no password if none exists. */
export async function redeemCompanySignInLink(token: string): Promise<{ customToken: string; returnTo: string }> {
  const payload = verifyAccountSignInToken(token);
  if (!payload) return refuse();
  if (!db || !authAdmin) throw new CompanySignInLinkError(503, "Sign-in is temporarily unavailable. Try again shortly.", "sign_in_link_unavailable");
  const store = db, auth = authAdmin;
  const address = normalizeAccessEmail(payload.email);
  if (accessRecordId(address) !== payload.sourceId) return refuse();
  const recordRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(payload.sourceId);
  const useRef = store.collection(SIGN_IN_LINK_USES).doc(payload.jti);
  const record = await store.runTransaction(async (tx) => {
    const current = (await tx.get(recordRef)).data() as RobotTeamAccessRecord | undefined;
    if (!approved(current) || normalizeAccessEmail(current.email) !== address || current.decidedAtIso !== payload.revision) return null;
    if ((await tx.get(useRef)).exists) return null;
    // Spent before the account is touched: a second use of the same link is refused even if this one fails later.
    tx.create(useRef, { recordId: payload.sourceId, usedAtIso: new Date().toISOString(), expiresAtMs: payload.exp * 1000 });
    return current;
  });
  if (!record) return refuse();
  let user;
  try { user = await auth.getUserByEmail(address); }
  catch (error: any) { if (error.code !== "auth/user-not-found") throw error; }
  if (user?.disabled) return refuse();
  if (!user) {
    const uid = `invited_${payload.sourceId}`;
    try {
      user = await auth.createUser({ uid, email: address, emailVerified: true, displayName: record.name || undefined });
    } catch (error: any) {
      if (!["auth/uid-already-exists", "auth/email-already-exists"].includes(error.code)) throw error;
      user = await auth.getUserByEmail(address);
    }
  } else if (!user.emailVerified) {
    // The link reached this inbox, which proves the address as a verification email would. An unverified account may
    // have been made by someone else with this address and their own password, waiting for the owner to verify it
    // (pre-account takeover): its password is removed and every session it holds is ended before it is marked verified.
    // The owner of the inbox can set a new password with "Forgot password?".
    const hasPassword = (user.providerData ?? []).some((provider: { providerId?: string }) => provider?.providerId === "password");
    await auth.updateUser(user.uid, { emailVerified: true, ...(hasPassword ? { providersToUnlink: ["password"] } : {}) });
    await auth.revokeRefreshTokens(user.uid);
  }
  // A new-job email's link opens its job; a link asked for on the sign-in page returns to the job it came from.
  return { customToken: await auth.createCustomToken(user.uid),
    returnTo: (payload.job ? companyJobReturnPath(`/jobs/${payload.job}`) : null)
      ?? companyJobReturnPath(record.returnToJob) ?? "/contact/robot-team" };
}
