import { authAdmin } from "../../client/src/lib/firebaseAdmin";
import { accessRecordId, getAccessRecordForEmail, requestAccessInvitation, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { createAccountInvitationToken, readAccountInvitationForRenewal, verifyAccountInvitationToken, type AccountInvitationPayload } from "./request-review-auth";
import { requestCompanySignInLink } from "./companySignInLink";
import { companyJobReturnPath } from "../../client/src/lib/authReturnPath";

export class AccountInvitationError extends Error {
  constructor(public status: number, message: string, public code = "account_invitation_required") { super(message); }
}
// Shown on the sign-up page under its "get a new invitation link" (RobotTeamSignUpFlow.tsx): the company is approved
// already, or its link was never one, so it is not told to apply again.
const deny = () => { throw new AccountInvitationError(403, "This invitation link no longer works. Use the link on this page to get a new one."); };

export function robotTeamAccountInvitation(record: RobotTeamAccessRecord) {
  if (record.status !== "approved" || !record.decidedAtIso || !record.decidedBy) return deny();
  return createAccountInvitationToken({ email: record.email.trim().toLowerCase(), workspaceType: "robot_team", sourceId: accessRecordId(record.email), revision: record.decidedAtIso });
}

/** Robot approval is server-owned; public site signup has no admission gate. */
export async function resolveAccountInvitation(token: string) {
  const payload = verifyAccountInvitationToken(token);
  if (!payload || payload.workspaceType !== "robot_team") return deny();
  const email = payload.email.trim().toLowerCase();
  const record = await getAccessRecordForEmail(email);
  if (!record || record.status !== "approved" || !record.decidedBy || record.decidedAtIso !== payload.revision || accessRecordId(email) !== payload.sourceId) return deny();
  return { ...payload, email, name: record.name, organization: record.company,
    returnTo: companyJobReturnPath(record.returnToJob) ?? "/contact/robot-team" };
}

/**
 * Whether an account already uses the address of a valid invitation (the invitation was used). Said only to the holder of
 * the signed link, whose address it is, so the page can offer sign-in instead of the create form; never for an address with
 * no valid invitation (`resolveAccountInvitation` refuses those first). False when accounts cannot be read.
 */
export async function invitationAccountExists(email: string): Promise<boolean> {
  if (!authAdmin) return false;
  try { return Boolean(await authAdmin.getUserByEmail(email)); }
  catch (error: any) { if (error.code === "auth/user-not-found") return false; throw error; }
}

/** Independent of client-writable profiles and library-open switches. */
export async function accountHasAdmission(email: string, workspaceType: AccountInvitationPayload["workspaceType"],
  /** The address's access record, when the caller has just read it. */
  known?: Awaited<ReturnType<typeof getAccessRecordForEmail>>) {
  if (workspaceType === "site_operator") return true;
  const record = known !== undefined ? known : await getAccessRecordForEmail(email);
  return Boolean(record?.status === "approved" && record.decidedBy && record.decidedAtIso);
}

/**
 * This endpoint provisions only approved robot-team accounts. Existing credentials are never replaced. `link`: the
 * invitation was delivered to this address, so it creates the account with no password and signs it in (owner,
 * 2026-11-23). It does so only while no account uses the address, which makes the invitation good for one sign-in: a
 * later visit uses an emailed sign-in link (`companySignInLink.ts`), a password or Google.
 */
export async function redeemAccountInvitation(token: string, mode: "link" | "google") {
  const invitation = await resolveAccountInvitation(token);
  if (!authAdmin) throw new AccountInvitationError(503, "Account creation is temporarily unavailable.");
  let existing;
  try { existing = await authAdmin.getUserByEmail(invitation.email); }
  catch (error: any) { if (error.code !== "auth/user-not-found") throw error; }
  if (existing) {
    if (mode === "link") throw new AccountInvitationError(409, "An account already uses this email. Sign in to continue.", "account_already_exists");
    if (existing.disabled) return deny();
    return { ready: true };
  }
  // An email-derived UID also makes concurrent redemptions converge; Firebase
  // enforces both UID and email uniqueness, without storing a password in Firestore.
  const uid = `invited_${accessRecordId(invitation.email)}`;
  // The invitation is bound to this address and was delivered to it, so the
  // account starts verified: a second verification email would only delay the
  // approved team's first workspace visit and the binding of its team.
  try {
    await authAdmin.createUser({ uid, email: invitation.email, emailVerified: true, displayName: invitation.name || undefined });
  } catch (error: any) {
    if (["auth/uid-already-exists", "auth/email-already-exists"].includes(error.code)) {
      if (mode === "google") return { ready: true };
      throw new AccountInvitationError(409, "An account already uses this email. Sign in to continue.", "account_already_exists");
    }
    throw error;
  }
  return mode === "google" ? { ready: true } : { customToken: await authAdmin.createCustomToken(uid) };
}

/** One new link per address in each five minutes, as a sign-in link (`companySignInLink.ts`). */
const NEW_LINK_WINDOW_MS = 5 * 60 * 1000;

/**
 * "Email me a new link" on an invitation that lapsed or was already used: no owner press, no address typed. The new link
 * goes only to the address the old invitation was made for, and only while that address is an approved company's. An
 * address with no account gets a fresh invitation (the approval email again); one that already has an account (the
 * invitation was used) gets a sign-in link instead, since a second invitation could not create it again. At most one of
 * either per address in five minutes. Says nothing of which, or of whether anything was sent; the token is never logged.
 */
export async function requestAccountInvitationAgain(token: string, nowMs = Date.now()): Promise<void> {
  const payload = readAccountInvitationForRenewal(token);
  if (!payload || payload.workspaceType !== "robot_team") return;
  const email = payload.email.trim().toLowerCase();
  if (accessRecordId(email) !== payload.sourceId) return;
  if (!authAdmin) throw new AccountInvitationError(503, "Account creation is temporarily unavailable.");
  let existing;
  try { existing = await authAdmin.getUserByEmail(email); }
  catch (error: any) { if (error.code !== "auth/user-not-found") throw error; }
  if (existing) { await requestCompanySignInLink(email, nowMs); return; }
  await requestAccessInvitation(email, { resendKey: `again-${Math.floor(nowMs / NEW_LINK_WINDOW_MS)}` });
}
