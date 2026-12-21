/**
 * A deployment company sees a job only after it has accepted the CURRENT Terms and Privacy Policy (planner, 18:50Z).
 * The Terms tell a site that a company "may use your job only to decide whether it can do it. It may not pass it on,
 * use it to train software, or keep it after we ask it to delete it": that is true only of a company that agreed.
 *
 * The mechanism is the account acceptance the workspace already uses (`client/src/lib/legalAcceptance.ts`): a
 * `termsAcceptance` record built by `buildLegalAcceptanceRecord` and checked by `isCurrentLegalAcceptance`. It is kept on
 * the company's account (`users/{uid}`, with `acceptedTerms`, `termsVersion`, `privacyVersion`) and on its approved
 * access record (`robotTeamAccess/{companyId}.termsAcceptance`), which every company-facing check reads, including the
 * ones that run at dispatch with no signed-in viewer. The two are kept in step on each signed-in visit.
 *
 * ONE predicate decides who may see jobs: `companyMaySeeJobs(record)` = approved, a deployment company (never a
 * technology partner), and a current acceptance. The viewer gate (`resolveViewerAccess`: library, job page, answer
 * route), every media request and introduction (`companyStillApproved`), the answer route's transaction, the automatic
 * send, and the dispatch gate of the new-job email call it. The dispatch gate of both introduction emails
 * (`introductionMayProceed`) asks only that the company is still an approved deployment company
 * (`companyMayCompleteIntroduction`, owner 2026-12-02): the press it follows needed the current Terms.
 * An outcome question to a company is NOT gated on Terms: it goes while the company is still an approved deployment
 * company (`isApprovedDeploymentCompanyRecord`, in `jobOutcomeGate.ts`), since it asks about an introduction already made.
 *
 * Only the server records an acceptance (stress test round 2, 2026-11-24: a company's own client could write
 * `users/{uid}.termsAcceptance`, with any date, and `syncCompanyTerms` copied it to the access record, so it saw jobs
 * without pressing "I agree"). The rules refuse a client write of every acceptance field, and each server write of an
 * account acceptance also writes `termsAcceptanceByServer` (`serverAcceptanceMarker`), a field no client may write:
 * `syncCompanyTerms` copies an account acceptance only when that mark names the same versions.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { buildLegalAcceptanceRecord, isCurrentLegalAcceptance, type ShownLegalVersions } from "../../client/src/lib/legalAcceptance";
import { hasInternalTestCompanyMarker, isInternalTestPair } from "./internalTestCompany";
import { forgetApprovedCompanies } from "./approvedCompanies";

export const TERMS_ACCEPTANCE_REQUIRED = "terms_acceptance_required";

type AccessLike = { status?: unknown; partnerRole?: unknown; termsAcceptance?: unknown; termsAcceptedByUid?: unknown } | null | undefined;

/** Why the server wrote an account's acceptance: the company's own press, a workspace's setup, a site's start form. */
export type ServerAcceptanceKind = "deployment_company" | "workspace_setup" | "site_start_form" | "site_claim" | "site_capture_intake";

/**
 * The server's mark beside an account acceptance it wrote (`users/{uid}.termsAcceptanceByServer`). The rules let no
 * client write it, nor any acceptance field.
 */
export function serverAcceptanceMarker(acceptance: { terms_version: string; privacy_version: string }, kind: ServerAcceptanceKind) {
  return { terms_version: acceptance.terms_version, privacy_version: acceptance.privacy_version, kind,
    recordedAtIso: new Date().toISOString() };
}

/**
 * The account holds a current acceptance the server wrote: its mark names the same versions. An acceptance with no mark
 * may have been written by the account's own client before the rules refused it, and is never copied.
 */
export function accountAcceptanceByServer(user: { termsAcceptance?: unknown; termsAcceptanceByServer?: unknown } | null | undefined): boolean {
  const acceptance = user?.termsAcceptance as { terms_version?: unknown; privacy_version?: unknown } | undefined;
  const mark = user?.termsAcceptanceByServer as { terms_version?: unknown; privacy_version?: unknown } | null | undefined;
  return isCurrentLegalAcceptance(acceptance) && Boolean(mark) && typeof mark === "object"
    && mark!.terms_version === acceptance!.terms_version && mark!.privacy_version === acceptance!.privacy_version;
}

/** The record holds an acceptance of the current Terms AND the current Privacy Policy. */
export function recordHasCurrentTerms(record: { termsAcceptance?: unknown } | null | undefined): boolean {
  return isCurrentLegalAcceptance(record?.termsAcceptance);
}

/**
 * Approved, a deployment company, and the current Terms accepted AS A SIGNED-IN ACT of its own: the acceptance carries
 * the accepting user's id (`termsAcceptedByUid`), written only by the signed-in accept route or copied by
 * `syncCompanyTerms` from that same person's signed-in account acceptance. The tick on the unsigned application form
 * (`applicationTermsAcceptance`, on applications before 2026-11-23 only) never satisfies it (planner, 19:50Z, G1).
 * Never a record carrying the internal test company's marker (owner, 2026-11-25, `internalTestCompany.ts`): that company
 * sees internal test jobs only, so it is kept out of every real job's path here.
 */
export function companyMaySeeJobs(record: AccessLike): boolean {
  return record?.status === "approved" && record.partnerRole !== "technology" && recordHasCurrentTerms(record)
    && typeof (record as { termsAcceptedByUid?: unknown }).termsAcceptedByUid === "string"
    && Boolean((record as { termsAcceptedByUid?: string }).termsAcceptedByUid) && !hasInternalTestCompanyMarker(record);
}

/**
 * Approved and a deployment company, whatever its Terms state: who an outcome question may still go to (G4). Never the
 * internal test company (its marker), which is introduced to no real job.
 */
export function isApprovedDeploymentCompanyRecord(record: AccessLike): boolean {
  return record?.status === "approved" && record.partnerRole !== "technology" && !hasInternalTestCompanyMarker(record);
}

/**
 * Who may act on THIS job, for a path that holds the job and the company (introductions, clarifications, their emails):
 * the pair (Fullshift's internal test company AND an internal test job, `internalTestCompany.ts`), or the one predicate
 * `companyMaySeeJobs`. Such a path reads the job's access with `internalTestPairAccessOptions` (`internalTestCompany.ts`),
 * so a company that passes here is still refused a job closed to it: a real company an internal test job, the test company
 * every real job.
 */
export function companyMayActOnJob(job: unknown, companyId: unknown, company: AccessLike): boolean {
  return isInternalTestPair(companyId, company, job) || companyMaySeeJobs(company);
}

/**
 * Who an introduction ALREADY PRESSED may still go to when its emails go (owner, 2026-12-02): the pair, as
 * `companyMayActOnJob` reads it, or a company still approved as a deployment company (`isApprovedDeploymentCompanyRecord`),
 * whatever its Terms state now. The press itself (`requestIntroduction`) needed the current Terms, as every new press and
 * every view of a job does; a Terms version that stops counting between the press and the email does not cancel the
 * introduction both sides agreed to. The email's other checks stand (`introductionMayProceed`).
 */
export function companyMayCompleteIntroduction(job: unknown, companyId: unknown, company: AccessLike): boolean {
  return isInternalTestPair(companyId, company, job) || isApprovedDeploymentCompanyRecord(company);
}

/**
 * A change to a company's record that lets it see jobs where it could not before wakes the waiting sends and queues its
 * one open-jobs email (`emailOpenJobsToCompany`). Not waited for, and it never fails what made the change. The module is
 * imported here because `jobAutoSend.ts` imports this one.
 */
export function tellCompanyItNowSeesJobs(companyId: string, before: AccessLike, after: AccessLike): void {
  if (companyMaySeeJobs(before) || !companyMaySeeJobs(after)) return;
  void import("./jobAutoSend").then(({ emailOpenJobsToCompany }) => emailOpenJobsToCompany(companyId)).catch(() => undefined);
}

/**
 * Record a signed-in company's acceptance of the current versions on its account and on its access record, in one
 * transaction. Only for an approved deployment company with a verified email.
 */
export async function recordCompanyTermsAcceptance(viewer: { uid: string; email: string }, companyId: string,
  shown?: ShownLegalVersions | null): Promise<boolean> {
  if (!db) throw new Error("company_terms_store_unavailable");
  const store = db;
  const accessRef = store.collection("robotTeamAccess").doc(companyId);
  const userRef = store.collection("users").doc(viewer.uid);
  return store.runTransaction(async tx => {
    const record = (await tx.get(accessRef)).data();
    if (!record || record.status !== "approved" || record.partnerRole === "technology"
      || String(record.email ?? "").trim().toLowerCase() !== viewer.email.trim().toLowerCase()) return false;
    const atIso = new Date().toISOString();
    const acceptance = buildLegalAcceptanceRecord({ acceptedAt: atIso, shown });
    tx.set(accessRef, { termsAcceptance: acceptance, termsAcceptedByUid: viewer.uid }, { merge: true });
    tx.set(userRef, { acceptedTerms: true, termsVersion: acceptance.terms_version, privacyVersion: acceptance.privacy_version,
      termsAcceptance: { ...acceptance, accepted_at: admin.firestore.FieldValue.serverTimestamp() },
      termsAcceptanceSource: { kind: "deployment_company", companyId },
      termsAcceptanceByServer: serverAcceptanceMarker(acceptance, "deployment_company") }, { merge: true });
    return true;
  // The pages read the approved companies again at once: the site's page says its job is posted (`approvedCompanies.ts`).
  }).finally(forgetApprovedCompanies);
}

/**
 * Keep the account and the access record in step on a signed-in visit, only between the same person's own signed-in
 * acts: a current acceptance the server wrote on this account (`accountAcceptanceByServer`) is copied to the access
 * record (with this user's id), and one the record holds from this same user is copied to the account. Best effort.
 */
export async function syncCompanyTerms(viewer: { uid: string }, companyId: string,
  record: { termsAcceptance?: unknown } | null): Promise<{ termsAcceptance?: unknown } | null> {
  if (!db || !record) return record;
  const userRef = db.collection("users").doc(viewer.uid);
  const user = (await userRef.get()).data();
  const onRecord = recordHasCurrentTerms(record);
  // Only an acceptance the server wrote (never one the account's own client could have written), and never one carried
  // over from a site's unsigned intake form, which is not a signed-in act of this company's.
  const onAccount = accountAcceptanceByServer(user) && user?.termsAcceptanceSource?.kind !== "site_capture_intake"
    && user?.termsAcceptanceByServer?.kind !== "site_capture_intake";
  if (onRecord && !onAccount && (record as { termsAcceptedByUid?: unknown }).termsAcceptedByUid === viewer.uid) {
    const acceptance = record.termsAcceptance as ReturnType<typeof buildLegalAcceptanceRecord>;
    await userRef.set({ acceptedTerms: true, termsVersion: acceptance.terms_version, privacyVersion: acceptance.privacy_version,
      termsAcceptance: acceptance, termsAcceptanceSource: { kind: "deployment_company", companyId },
      termsAcceptanceByServer: serverAcceptanceMarker(acceptance, "deployment_company") }, { merge: true });
  } else if (!onRecord && onAccount) {
    await db.collection("robotTeamAccess").doc(companyId).set({ termsAcceptance: user!.termsAcceptance, termsAcceptedByUid: viewer.uid }, { merge: true });
    forgetApprovedCompanies();
    const copied = { ...record, termsAcceptance: user!.termsAcceptance, termsAcceptedByUid: viewer.uid };
    tellCompanyItNowSeesJobs(companyId, record, copied);
    return copied as typeof record;
  }
  return record;
}
