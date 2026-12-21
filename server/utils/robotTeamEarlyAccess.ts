/**
 * Early access for robot teams.
 *
 * Until a company is approved it sees no site tasks: not the library, not a
 * plan, not the site catalog. Every application needs manual approval.
 * The decision is recorded server-side in a collection clients
 * cannot read or write, because a flag on `users/{uid}` would be client-writable.
 *
 * The approval then belongs to the team, not to an email address. When the
 * approved, verified account first signs in (or registers with its invitation)
 * the application is bound to the team record (`accessApproval` on the team,
 * `teamIds` on the application), and from then on access is a question about
 * the team: its bound account and its agent keys see jobs while the
 * application stays approved. Approvals given before this binding existed are
 * bound to the account's teams the first time they are used.
 *
 * Since jobs are shared in full (2026-11-12), the library, a job's page and its media need a signed-in, verified,
 * approved account. There is no switch that opens them.
 */
import { createHash } from "node:crypto";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import type { UpdatePreferences } from "../../client/src/types/updatePreferences";
import type { ArrivalSource } from "../../client/src/lib/arrivalSource";
import type { AccessFit } from "./robotTeamAccessFit";
import { getRobotTeam, registerSelfServeTeam } from "./robotTeamRegistry";
import { bindTeamToAccount, teamsForAccount, type AccountHolder } from "./robotTeamAccounts";
import { ROBOT_TEAMS_COLLECTION, type RobotTeamRecord } from "../types/robot-team-registry";
import type { AccessEmailNotification } from "./robotTeamAccessEmails";
import type { CompanyCheck } from "../../client/src/lib/companyCheck";
import { hasInternalTestCompanyMarker } from "./internalTestCompany";
import { appOrigin } from "./appOrigin";
import { forgetApprovedCompanies } from "./approvedCompanies";

export const ROBOT_TEAM_ACCESS_COLLECTION = "robotTeamAccess";

export type RobotTeamAccessStatus = "applied" | "approved" | "declined";

export interface RobotTeamAccessApplication {
  partnerRole?: "deployment" | "technology" | null;
  returnToJob?: string;
  name: string;
  email: string;
  company: string;
  website: string | null;
  /** Asked on applications before 2026-11-23 only (the application is four fields now); kept readable on old records. */
  robot?: string | null;
  workWanted?: string | null;
  region?: string | null;
  /** The application's old "Fullshift updates" box, on records before 2026-11-23 only. */
  optionalUpdates?: boolean;
  /** Where the company arrived from, cleaned (`arrivalSource.ts`); counted by source in the owner's numbers. */
  arrivalSource?: ArrivalSource;
}

export interface RobotTeamAccessRecord extends RobotTeamAccessApplication {
  /** "invite" when a person granted access after a call, rather than on an application. */
  updatePreferences?: UpdatePreferences;
  preferencesAccountUid?: string;
  newJobAlertsOptIn?: boolean;
  source?: "application" | "invite";
  /** The fit checklist as it stood on the latest application. */
  fit?: AccessFit | null;
  status: RobotTeamAccessStatus;
  appliedAtIso: string;
  updatedAtIso: string;
  decidedAtIso: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  /** The teams this approval covers. Written only by `bindAccessApprovalToTeam`. */
  teamIds?: string[];
  /**
   * The Terms and Privacy Policy acceptance (`buildLegalAcceptanceRecord`), written only by the signed-in accept route
   * (or copied from the same person's signed-in account acceptance), with `termsAcceptedByUid`. Jobs are shown only
   * while it is the current versions (`companyTerms.ts`).
   */
  termsAcceptance?: unknown;
  termsAcceptedByUid?: string;
  /** On applications before 2026-11-23 only: what the unsigned form showed. Never lets a company see a job. */
  applicationTermsAcceptance?: unknown;
  /** The automatic check on a new application (`companyCheck.ts`): evidence only. */
  companyCheck?: CompanyCheck;
  /** The decision's note was written for the company, and its application page shows it (owner, 2026-12-02). */
  noteForCompany?: boolean;
  /** Earlier decisions on this record, oldest first, kept when a declined company applied again (owner, 2026-12-02). */
  decisionHistory?: AccessDecisionHistoryEntry[];
  /**
   * Each time the approval email went again with a fresh set-up link, newest last (`approvedCompanyLinks.ts`): the owner's
   * "Send a new link", or the one automatic reminder before the link lapses. Kept to the latest 20.
   */
  linkSends?: ApprovalLinkSend[];
  /** The one automatic reminder for an approval (its `decidedAtIso`): never sent twice for the same approval. */
  approvalReminder?: { revision: string; sentAtIso: string; outboxId: string | null } | null;
}

/** One send of the approval email with a fresh set-up link. */
export interface ApprovalLinkSend {
  atIso: string;
  by: "owner" | "reminder";
  /** The signed-in staff member who pressed "Send a new link"; absent on a reminder. */
  actor?: string | null;
  /** The approval it was sent for. */
  revision: string;
  outboxId: string | null;
}

/** One earlier decision, as it stood when the company applied again. */
export interface AccessDecisionHistoryEntry {
  status: Exclude<RobotTeamAccessStatus, "applied">;
  appliedAtIso: string;
  decidedAtIso: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  noteForCompany?: boolean;
}

/** `decidedBy` on a decision the owner made from the one-press link in their email (`companyApplicationLinks.ts`). */
export const OWNER_EMAIL_LINK_DECIDED_BY = "owner via emailed link";

/** The latest earlier decline of a record that applied again, for the owner's "Applied again; declined on <date>". */
export function lastDecline(record: Pick<RobotTeamAccessRecord, "decisionHistory"> | null | undefined): AccessDecisionHistoryEntry | null {
  const history = Array.isArray(record?.decisionHistory) ? record!.decisionHistory : [];
  return [...history].reverse().find(entry => entry?.status === "declined") ?? null;
}

/** What a viewer of the task library is allowed to see, and why. */
export interface LibraryAccess {
  /** "approved" is the only status that sees tasks. */
  status: RobotTeamAccessStatus | "none";
  signedIn: boolean;
  emailVerified: boolean;
  /** True when the viewer may see site tasks. */
  allowed: boolean;
  /** Fullshift staff (admin/ops), who also see records no team is shown. */
  staff: boolean;
  /** An approved deployment company that must accept the current Terms and Privacy Policy before it sees any job. */
  termsRequired?: boolean;
  /**
   * An approved account that is not a deployment company: a technology partner, or Fullshift's internal test company.
   * It sees no site's job; its pages say jobs are shown to approved deployment companies, not "Apply" (C-7).
   */
  notDeploymentCompany?: true;
}


export const EARLY_ACCESS_REQUIRED = {
  error:
    "Fullshift is in early access for robot teams. Site tasks are shown to approved teams only; register interest for manual review when a real task fits.",
  code: "early_access_required",
  get apply() {
    return `${appOrigin()}/contact/robot-team`;
  },
} as const;

export function normalizeAccessEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function accessRecordId(email: string): string {
  return createHash("sha256").update(normalizeAccessEmail(email)).digest("hex");
}

export async function getAccessRecordForEmail(email: string | null | undefined): Promise<RobotTeamAccessRecord | null> {
  if (!db || !email) return null;
  const snap = await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(accessRecordId(email)).get();
  return snap.exists ? (snap.data() as RobotTeamAccessRecord) : null;
}

/**
 * What an application form answers, the retired forms' answers too: a new application replaces them all. Everything else
 * on a record is carried over, so a field another part of the site adds later is never lost here or on an invitation.
 */
const APPLICATION_ANSWERS = ["robot", "workWanted", "region", "optionalUpdates", "applicationTermsAcceptance", "fit",
  "supportedSystems", "pilotPackage", "testSite"];

/** The record's earlier decisions, with its decline added when it stands declined. */
function historyWithDecline(prior: RobotTeamAccessRecord | null): AccessDecisionHistoryEntry[] {
  return [...(Array.isArray(prior?.decisionHistory) ? prior!.decisionHistory : []),
    ...(prior?.status === "declined" ? [{ status: "declined" as const, appliedAtIso: prior.appliedAtIso,
      decidedAtIso: prior.decidedAtIso ?? null, decidedBy: prior.decidedBy ?? null, decisionNote: prior.decisionNote ?? null,
      ...(prior.noteForCompany ? { noteForCompany: true } : {}) }] : [])];
}

/**
 * Record an application from the unsigned form. A second application from the same address replaces the details while
 * the first is still pending. A declined company may apply again (owner, 2026-12-02): the record goes back to waiting
 * with the new details and a new application date, keeps the decline in `decisionHistory`, and is checked again. An
 * approved record, and any technology partner's, is left exactly as it is: a stranger who types an approved company's
 * address can never reset it.
 */
export async function recordAccessApplication(
  application: RobotTeamAccessApplication,
): Promise<{ record: RobotTeamAccessRecord; created: boolean; reapplied?: true; unchanged?: true; notification: AccessEmailNotification }> {
  if (!db) throw new Error("firestore_unavailable");
  const { NO_ACCESS_EMAIL } = await import("./robotTeamAccessEmails");
  const email = normalizeAccessEmail(application.email);
  const ref = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(accessRecordId(email));
  const now = new Date().toISOString();
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    const prior = existing.exists ? (existing.data() as RobotTeamAccessRecord) : null;
    // The form is unsigned: an application for an approved company's email, or a technology partner's, changes NOTHING
    // on it. The route answers exactly as for a new application, so it does not reveal that the email is known (planner,
    // 19:50Z, G1); what differs goes only to the address's own inbox (`applicationReceipt.ts`).
    if (prior && (prior.partnerRole === "technology" || (prior.status !== "applied" && prior.status !== "declined"))) {
      return { record: prior, created: false, unchanged: true as const, notification: NO_ACCESS_EMAIL };
    }
    const reapplied = prior?.status === "declined";
    const returnToJob = application.returnToJob ?? prior?.returnToJob;
    // The first arrival that brought the company stays its source; a later application only fills one that is missing.
    const arrivalSource = prior?.arrivalSource ?? application.arrivalSource;
    const history = historyWithDecline(prior);
    const kept: Partial<RobotTeamAccessRecord> & Record<string, unknown> = { ...(prior ?? {}) };
    for (const field of APPLICATION_ANSWERS) delete kept[field];
    // The earlier decision's note does not stand beside a waiting application.
    delete kept.noteForCompany;
    // The automatic checks stay with what they checked: the same email and website, while it waits.
    if (reapplied || (prior?.website ?? null) !== (application.website ?? null)) {
      delete kept.companyCheck;
      delete kept.companyRecheck;
    }
    const record: RobotTeamAccessRecord = {
      ...kept,
      ...application,
      ...(returnToJob ? { returnToJob } : {}),
      ...(arrivalSource ? { arrivalSource } : {}),
      partnerRole: application.partnerRole ?? prior?.partnerRole ?? null,
      // Job emails start on once approved (owner, 2026-11-20).
      newJobAlertsOptIn: prior?.newJobAlertsOptIn ?? true,
      ...(history.length ? { decisionHistory: history } : {}),
      email,
      source: prior?.source ?? "application",
      status: "applied",
      appliedAtIso: reapplied ? now : prior?.appliedAtIso ?? now,
      updatedAtIso: now,
      decidedAtIso: null,
      decidedBy: null,
      decisionNote: null,
    };
    // The receipt by email (owner, 2026-12-02, reversing 2026-11-19's "no receipt") is queued by the route after its answer.
    tx.set(ref, record);
    return { record, created: !prior, ...(reapplied ? { reapplied: true as const } : {}), notification: NO_ACCESS_EMAIL };
  });
}

export async function decideAccessApplication(params: {
  id: string;
  status: Exclude<RobotTeamAccessStatus, "applied">;
  note: string | null;
  decidedBy: string;
  /** Decide only while this holds for the stored record (the automatic check: still the application it checked). */
  guard?: (prior: RobotTeamAccessRecord) => boolean;
  /** Fields written with the decision (the automatic check's record). */
  extra?: Partial<Pick<RobotTeamAccessRecord, "companyCheck">>;
  /** The note was written for the company: its application page shows it. Otherwise the note is internal. */
  noteForCompany?: boolean;
}): Promise<{ record: RobotTeamAccessRecord; notification: AccessEmailNotification } | null> {
  if (!db) throw new Error("firestore_unavailable");
  const { prepareAccessEmail, NO_ACCESS_EMAIL } = await import("./robotTeamAccessEmails");
  const { tellCompanyItNowSeesJobs } = await import("./companyTerms");
  const ref = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(params.id);
  let before: RobotTeamAccessRecord | null = null;
  const decided = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const prior = snap.data() as RobotTeamAccessRecord;
    before = prior;
    if (params.guard && !params.guard(prior)) return null;
    // Replaying the same decision keeps its invitation revision and notice key.
    // A new decision must be newer even if two decisions share a clock tick.
    const unchanged = prior.status === params.status && prior.decidedAtIso && prior.decidedBy;
    const now = new Date(Math.max(Date.now(), (Date.parse(prior.decidedAtIso ?? "") || 0) + 1)).toISOString();
    const update = {
      status: params.status,
      decidedAtIso: unchanged ? prior.decidedAtIso : now,
      decidedBy: unchanged ? prior.decidedBy : params.decidedBy,
      decisionNote: params.note,
      noteForCompany: Boolean(params.note && params.noteForCompany),
      updatedAtIso: now,
      ...(params.extra ?? {}),
    };
    const record = { ...prior, ...update };
    // An approval is emailed, and a declined applicant gets one fixed email (owner, 2026-11-23). Withdrawing an earlier
    // approval, or pressing it again, sends nothing; the decline email is queued in this same commit.
    const declinedApplicant = record.status === "declined" && prior.status === "applied";
    const notice = record.status === "approved" || declinedApplicant
      ? await prepareAccessEmail(tx, { kind: record.status === "approved" ? "robot_team_access_approved"
        : "robot_team_access_declined", recordId: params.id, record }) : null;
    tx.set(ref, update, { merge: true });
    notice?.write();
    return { record, notification: notice?.notification ?? NO_ACCESS_EMAIL };
  // The pages read the approved companies again at once (`approvedCompanies.ts`).
  }).finally(forgetApprovedCompanies);
  if (decided) tellCompanyItNowSeesJobs(params.id, before, decided.record);
  return decided;
}

/**
 * Grant access to a team a person already spoke with: the outbound path.
 * It is bound to the email exactly as an approval is, so it cannot be passed
 * on the way an invite code can. An existing approval is kept as it was.
 */
export async function inviteRobotTeam(params: {
  name: string;
  email: string;
  company: string;
  note: string | null;
  invitedBy: string;
}): Promise<{ record: RobotTeamAccessRecord; created: boolean; alreadyApproved: boolean; notification: AccessEmailNotification }> {
  if (!db) throw new Error("firestore_unavailable");
  const { prepareAccessEmail } = await import("./robotTeamAccessEmails");
  const { tellCompanyItNowSeesJobs } = await import("./companyTerms");
  const email = normalizeAccessEmail(params.email);
  const ref = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(accessRecordId(email));
  let before: RobotTeamAccessRecord | null = null;
  const invited = await db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    const prior = existing.exists ? (existing.data() as RobotTeamAccessRecord) : null;
    before = prior;
    if (prior?.status === "approved") {
      const notice = await prepareAccessEmail(tx, { kind: "robot_team_access_approved", recordId: ref.id, record: prior });
      notice.write();
      return { record: prior, created: false, alreadyApproved: true, notification: notice.notification };
    }
    const now = new Date(Math.max(Date.now(), (Date.parse(prior?.decidedAtIso ?? "") || 0) + 1)).toISOString();
    const history = historyWithDecline(prior);
    const record: RobotTeamAccessRecord = {
      ...(prior ?? {}),
      newJobAlertsOptIn: prior?.newJobAlertsOptIn ?? true,
      name: params.name,
      email,
      company: params.company,
      website: prior?.website ?? null,
      robot: prior?.robot ?? "",
      workWanted: prior?.workWanted ?? params.note ?? "",
      region: prior?.region ?? null,
      partnerRole: prior?.partnerRole ?? null,
      source: prior?.source ?? "invite",
      fit: prior?.fit ?? null,
      status: "approved",
      appliedAtIso: prior?.appliedAtIso ?? now,
      updatedAtIso: now,
      decidedAtIso: now,
      decidedBy: params.invitedBy,
      decisionNote: params.note,
      ...(history.length ? { decisionHistory: history } : {}),
    };
    // An earlier decision's note for the company does not stand beside this one.
    delete record.noteForCompany;
    const notice = await prepareAccessEmail(tx, { kind: "robot_team_access_approved", recordId: ref.id, record });
    tx.set(ref, record);
    notice.write();
    return { record, created: !prior, alreadyApproved: false, notification: notice.notification };
  }).finally(forgetApprovedCompanies);
  tellCompanyItNowSeesJobs(ref.id, before, invited.record);
  return invited;
}

/** An explicit lost-link request rechecks current approval in the queue transaction. */
export async function requestAccessInvitation(email: string, options: { resendKey?: string } = {}): Promise<AccessEmailNotification | null> {
  if (!db) throw new Error("firestore_unavailable");
  const { prepareAccessEmail } = await import("./robotTeamAccessEmails");
  const ref = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(accessRecordId(email));
  return db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data() as RobotTeamAccessRecord | undefined;
    if (record?.status !== "approved") return null;
    const notice = await prepareAccessEmail(tx, { kind: "robot_team_access_approved", recordId: ref.id, record,
      ...(options.resendKey ? { resendKey: options.resendKey } : { resend: true }) });
    notice.write();
    return notice.notification;
  });
}

export async function listAccessApplications(limit = 200): Promise<Array<RobotTeamAccessRecord & { id: string }>> {
  if (!db) return [];
  const collection = db.collection(ROBOT_TEAM_ACCESS_COLLECTION);
  const recent = await collection.orderBy("updatedAtIso", "desc").limit(limit).get();
  const rows = recent.docs.map(doc => ({ id: doc.id, ...(doc.data() as RobotTeamAccessRecord) }));
  // Newer decisions must never push an unanswered request out of the review queue.
  if (rows.length < limit) return rows;
  const seen = new Set(rows.map(row => row.id));
  const waiting = await collection.where("status", "==", "applied").get();
  const older = waiting.docs.filter(doc => !seen.has(doc.id)).map(doc => ({ id: doc.id, ...(doc.data() as RobotTeamAccessRecord) }));
  return rows.concat(older.sort((a, b) => b.appliedAtIso.localeCompare(a.appliedAtIso)));
}

type ViewerIdentity = {
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  isOps: boolean;
} | null;

/**
 * Bind an approved application to a team: the team record carries the
 * approval and the application lists the team. Idempotent. A team already
 * covered by a different application keeps that one.
 */
export async function bindAccessApprovalToTeam(recordId: string, teamId: string): Promise<boolean> {
  if (!db) return false;
  const recordRef = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId);
  const teamRef = db.collection(ROBOT_TEAMS_COLLECTION).doc(teamId);
  return db.runTransaction(async (tx) => {
    const recordSnap = await tx.get(recordRef);
    const teamSnap = await tx.get(teamRef);
    const record = recordSnap.exists ? (recordSnap.data() as RobotTeamAccessRecord) : null;
    if (record?.status !== "approved" || !teamSnap.exists) return false;
    const current = (teamSnap.data() as RobotTeamRecord).accessApproval;
    if (current && current.accessRecordId !== recordId) return false;
    const now = new Date().toISOString();
    if (!current) {
      tx.set(teamRef, {
        accessApproval: {
          accessRecordId: recordId,
          approvedBy: record.decidedBy ?? null,
          approvedAtIso: record.decidedAtIso ?? null,
          boundAtIso: now,
        },
        updatedAt: now,
      }, { merge: true });
    }
    if (!(record.teamIds ?? []).includes(teamId)) {
      tx.set(recordRef, { teamIds: [...(record.teamIds ?? []), teamId] }, { merge: true });
    }
    return true;
  });
}

/**
 * Reserve an approval for one registration, in a transaction, before its team
 * is created: two concurrent registrations with one invitation cannot both
 * see no team and each create one. The binding that follows records the team;
 * a reservation whose registration failed lapses after two minutes.
 */
export async function reserveApprovalForRegistration(recordId: string, nowMs = Date.now()):
  Promise<"reserved" | "team_exists" | "in_progress" | "not_approved"> {
  if (!db) throw new Error("firestore_unavailable");
  const ref = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const record = snap.exists ? (snap.data() as RobotTeamAccessRecord & { registrationReservedUntilMs?: number }) : null;
    if (record?.status !== "approved") return "not_approved";
    if ((record.teamIds ?? []).length) return "team_exists";
    if ((record.registrationReservedUntilMs ?? 0) > nowMs) return "in_progress";
    tx.set(ref, { registrationReservedUntilMs: nowMs + 120_000 }, { merge: true });
    return "reserved";
  });
}

/**
 * The teams an approval covers. An approval given before approvals were bound
 * to teams covers none yet; it is bound first to the teams its approved
 * account already holds, so registering another team cannot strand them.
 */
export async function teamsCoveredByApproval(email: string): Promise<string[]> {
  if (!db) return [];
  const normalized = normalizeAccessEmail(email);
  const record = await getAccessRecordForEmail(normalized);
  if (record?.status !== "approved") return [];
  if ((record.teamIds ?? []).length) return record.teamIds!;
  const held = await db.collection(ROBOT_TEAMS_COLLECTION).where("accountEmail", "==", normalized).limit(20).get();
  const covered: string[] = [];
  for (const doc of held.docs) {
    if (!(doc.data() as RobotTeamRecord).accountUid) continue;
    if (await bindAccessApprovalToTeam(accessRecordId(normalized), doc.id)) covered.push(doc.id);
  }
  return covered;
}

/** Whether a team's own approval stands: the application it is bound to is still approved. */
async function teamApprovalStands(team: RobotTeamRecord): Promise<boolean> {
  const recordId = team.accessApproval?.accessRecordId;
  if (!db || !recordId) return false;
  const snap = await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId).get();
  return snap.exists && (snap.data() as RobotTeamAccessRecord).status === "approved";
}

// One binding per account at a time on this instance, so the library, the
// workspace and account setup arriving together create one team, not three.
const ensuring = new Map<string, Promise<string | null>>();

/**
 * The team an approved, verified account acts for, with the approval bound to
 * it. In order: a team of this account the approval already covers; a team
 * the approval covers that no account holds yet (registered with the
 * invitation), which this account takes; the account's existing teams, for an
 * approval given before approvals were bound to teams; otherwise a new team
 * under the approved company name. Null when the account is not approved or
 * not verified, or the approval covers a team another account holds.
 */
export function ensureApprovedTeamForAccount(holder: AccountHolder): Promise<string | null> {
  const key = holder.uid;
  const previous = ensuring.get(key) ?? Promise.resolve(null);
  const next = previous.catch(() => null).then(() => ensureApprovedTeamOnce(holder));
  ensuring.set(key, next);
  return next.finally(() => { if (ensuring.get(key) === next) ensuring.delete(key); });
}

async function ensureApprovedTeamOnce(holder: AccountHolder): Promise<string | null> {
  if (!db || !holder.verified || !holder.uid || !holder.email) return null;
  const email = normalizeAccessEmail(holder.email);
  const recordId = accessRecordId(email);
  const record = await getAccessRecordForEmail(email);
  if (record?.status !== "approved") return null;
  const owned = await teamsForAccount(holder.uid);
  const covered = owned.find((team) => team.accessApproval?.accessRecordId === recordId);
  if (covered) return covered.id;
  for (const teamId of record.teamIds ?? []) {
    const team = await getRobotTeam(teamId);
    if (!team) continue;
    if (team.accountUid === holder.uid) return teamId;
    if (!team.accountUid) {
      await bindTeamToAccount(teamId, { ...holder, email });
      return teamId;
    }
  }
  if ((record.teamIds ?? []).length) return null;
  if (owned.length) {
    let bound: string | null = null;
    for (const team of owned) {
      if (await bindAccessApprovalToTeam(recordId, team.id)) bound ??= team.id;
    }
    return bound;
  }
  const created = await registerSelfServeTeam({
    name: record.company?.trim() || email.split("@")[1] || "Robot team",
    contactEmail: email,
  });
  if (!created) return null;
  await bindTeamToAccount(created.id, { ...holder, email });
  await bindAccessApprovalToTeam(recordId, created.id);
  return created.id;
}

/**
 * What a signed-in (or anonymous) viewer of the library may see. Staff always
 * see it, so the people recommending teams to sites can see what teams would.
 * Access needs a verified email (an unverified address is anyone's to type)
 * and a team the approval covers, which an approved account is bound to on
 * first use.
 */
export async function resolveViewerAccess(viewer: ViewerIdentity): Promise<LibraryAccess> {
  const signedIn = Boolean(viewer);
  const emailVerified = Boolean(viewer?.emailVerified);
  const staff = Boolean(viewer?.isOps);
  if (staff) return { status: "approved", signedIn, emailVerified, allowed: true, staff };
  // Jobs are shared in full with approved deployment companies (2026-11-12): every viewer must be signed in, verified
  // and approved.
  if (!viewer) return { status: "none", signedIn, emailVerified, allowed: false, staff };

  let record: RobotTeamAccessRecord | null = null;
  try {
    record = await getAccessRecordForEmail(viewer.email);
  } catch (error) {
    logger.warn({ error }, "Could not read robot-team access; treating as not approved");
  }
  const status = record?.status ?? "none";
  // Fullshift's internal test company (`internalTestCompany.ts`), or any record carrying its marker: no library of real
  // jobs, no team bound, no Terms prompt. The test company opens an internal test job's own page only, where the job page
  // route checks the company itself (`loadCompanyJobPage`).
  if (hasInternalTestCompanyMarker(record)) return { status, signedIn, emailVerified, allowed: false, staff,
    ...(status === "approved" ? { notDeploymentCompany: true as const } : {}) };
  let allowed = false;
  // Jobs are shared with approved DEPLOYMENT companies (the v4 statement): a technology partner sees no site job.
  let termsRequired = false;
  if (status === "approved" && record?.partnerRole !== "technology" && emailVerified && viewer.uid && viewer.email) {
    try {
      allowed = Boolean(await ensureApprovedTeamForAccount({ uid: viewer.uid, email: viewer.email, verified: true }));
    } catch (error) {
      logger.warn({ error }, "Could not bind the approved account to its team; treating as not approved");
    }
    // The current Terms and Privacy Policy must be accepted, signed in, before any job is seen (`companyTerms.ts`). A
    // current acceptance this same person gave signed in on the account is carried to the record first; the tick on the
    // application form never is (G1).
    if (allowed) {
      const { companyMaySeeJobs, syncCompanyTerms } = await import("./companyTerms");
      const synced = await syncCompanyTerms({ uid: viewer.uid }, accessRecordId(viewer.email), record).catch(() => record);
      if (!companyMaySeeJobs({ ...record, ...(synced ?? {}) } as RobotTeamAccessRecord & { termsAcceptance?: unknown })) {
        allowed = false;
        termsRequired = true;
      }
    }
  }
  return { status, signedIn, emailVerified, allowed, staff, ...(termsRequired ? { termsRequired } : {}),
    ...(status === "approved" && record?.partnerRole === "technology" ? { notDeploymentCompany: true as const } : {}) };
}

/**
 * Whether an agent-key team may see site tasks: the team's own approval
 * stands. The contact email a team typed at registration proves nothing.
 */
export async function teamHasEarlyAccess(teamId: string): Promise<boolean> {
  // The open value of the switch admits nobody (2026-11-12): the team's own approval decides.
  try {
    const team = await getRobotTeam(teamId);
    if (!team) return false;
    if (team.accessApproval) return await teamApprovalStands(team);
    // An approval given before approvals were bound to teams: the team is
    // bound to the verified account of an approved application that covers no
    // team yet. Bind it to every team that account holds now, once.
    const email = team.accountUid ? team.accountEmail : null;
    if (!email) return false;
    const record = await getAccessRecordForEmail(email);
    if (record?.status !== "approved" || (record.teamIds ?? []).length) return false;
    const recordId = accessRecordId(email);
    for (const owned of await teamsForAccount(team.accountUid!)) {
      if (owned.id !== teamId) await bindAccessApprovalToTeam(recordId, owned.id);
    }
    return await bindAccessApprovalToTeam(recordId, teamId);
  } catch (error) {
    logger.warn({ error, teamId }, "Could not check robot-team early access; refusing");
    return false;
  }
}
