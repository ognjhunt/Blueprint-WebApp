/**
 * The automatic send (package E, E4; owner, 2026-11-12: every step is automatic).
 *
 * When a job first becomes listed (`teamJobAccess(record).listed`, the whole E2 rule), one transaction:
 * - records one `companySends` row per approved deployment company, `sentBy: "system"`, id `system-<companyId>`;
 * - queues the new-job email (kind `robot_team_new_task`) to each of those companies that has not turned job emails
 *   off and is not suppressed (`companyWantsJobEmails`, owner 2026-11-20); the dispatch gate (`jobAlertIsCurrent`) re-checks listing, approval, preference and suppression;
 *   by the company's choice in Settings (owner-approved, 2026-11-30; finding C-18, `companyJobEmailChoice`), only a job that
 *   fits one of its published deployment offers on paper (every job while it has none, and its email says why), and held
 *   for its one email a day instead (`jobDigest.ts`);
 * The site gets no email of its own here: its job link email already said where the job goes (to approved deployment
 *   companies once posted), and how to stop (ledger AL38, 2026-11-23).
 * - writes `company_auto_send = { schemaVersion: 1, sentAtIso, count }` on the job, so it happens once.
 * A job with no approved deployment company yet is left for a later pass. A company that accepts the Terms after a job
 * was sent sees it in its library and gets ONE email about the jobs open to it (`emailOpenJobsToCompany`, audit B-03).
 * A worker sweep catches any moment that was missed.
 *
 * Nothing identifying the site is written here: the email carries the job's one title for companies (`companyJobTitle.ts`),
 * the kind of job, the country, the job's link and (owner, 2026-12-02) the summary's chips and the description's first
 * lines exactly as a company reads them on the job's page after the name check (`newJobEmailWords`), none until then.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { COMPANY_SENDS_COLLECTION, companyJobUrl } from "./jobCompanies";
import { companyMaySeeJobs } from "./companyTerms";
import { newJobEmail, openJobsEmail, type NewJobEmailScope } from "./robotTeamAccessEmails";
import { ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { companyJobHeadline, countryOf } from "./companyJobPage";
import { companyJobTitleToSettle, storeSettledCompanyJobTitle } from "./companyJobTitle";
import { readJobFacts } from "./jobFacts";
import { posterVerifiedForCompanies } from "./jobValidated";
import { jobHeadline, rateInWords } from "../../client/src/lib/companyJobPage";
import { jobTitleForDisplay } from "../../client/src/types/taskBrowse";
import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
import { companyJobEmailChoice, companyWantsJobEmails, NEW_JOB_ALERT_SCHEMA, newJobAlertKey, OPEN_JOBS_ALERT_MAX_JOBS,
  suppressedForJobAlerts } from "./newJobAlerts";
import { companyPublishedOffers, PILOT_OFFERS_COLLECTION, pilotFitJobOf } from "./pilotOffers";
import { anyOfferFits } from "./companyOffers";
import { holdForDigest, readDigestHold, type DigestHold } from "./jobDigest";
import { createAutomationLeaderLease, type AutomationLeaderLease } from "./automationLeaderLease";
import { createAccountSignInToken, JOB_EMAIL_SIGN_IN_TTL_SECONDS } from "./request-review-auth";
import { recordWorkerLoopPass } from "./workerHeartbeat";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "./emailLayout";
import { COMPANY_RESPONSE_SECTION, toSection } from "../../client/src/lib/jobPageSections";
import { appOrigin } from "./appOrigin";

export const AUTO_SEND_FIELD = "company_auto_send";

export type AutoSendResult =
  | { sent: true; count: number; emailed: number; sentAtIso: string }
  | { sent: false; reason: "not_listed" | "already_sent" | "no_companies" | "store_unavailable" };

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";


/** Whether a robotTeamAccess row is one the automatic send would send to: a valid id and `companyMaySeeJobs`. */
const companyRowMaySeeJobs = (row: { id: string; data: RobotTeamAccessRecord }) =>
  /^[a-f0-9]{64}$/.test(row.id) && companyMaySeeJobs(row.data);

const ANY_COMPANY_CACHE_MS = 60_000;
let anyCompanyCache: { atMs: number; value: boolean } | null = null;
/**
 * Whether at least one approved deployment company may see jobs right now, by the same rule the automatic send uses.
 * The site's job page says its job is posted only when this holds. A yes is cached for a minute, since every page view
 * asks; a no is read again each time, so the page says posted as soon as a company accepts the Terms.
 */
export async function anyCompanyMaySeeJobs(nowMs = Date.now()): Promise<boolean> {
  if (anyCompanyCache && nowMs - anyCompanyCache.atMs < ANY_COMPANY_CACHE_MS) return anyCompanyCache.value;
  if (!db) return false;
  const approved = await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved").get();
  const value = approved.docs.some(doc => companyRowMaySeeJobs({ id: doc.id, data: (doc.data() ?? {}) as RobotTeamAccessRecord }));
  anyCompanyCache = value ? { atMs: nowMs, value } : null;
  return value;
}
/** For tests: forget the cached answer. */
export function resetAnyCompanyMaySeeJobsCache() { anyCompanyCache = null; }

/** Send one job to every approved deployment company, once. Idempotent: a second call finds the marker and does nothing. */
export async function sendJobToApprovedCompanies(requestId: string, now: () => Date = () => new Date()): Promise<AutoSendResult> {
  if (!db) return { sent: false, reason: "store_unavailable" };
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(requestId);
  // The job's one title for companies (owner-approved 2026-11-30, C2-2, X2-6; `companyJobTitle.ts`): the brief's title once
  // its words are cleared by the name check, else the summary line, else the category title, settled now and stored with
  // the send, so the email, the digest, the card, the page and every later email name the job the same way. A brief
  // still being written, the name check and the summary line are waited for a few seconds each. Already settled for this
  // description: nothing is waited for (a changed description is settled here again, as the site's change calls the send).
  const before = await loadCompanyJobAccess(requestId).catch(() => null);
  const settling = before?.record && before.access.listed ? await companyJobTitleToSettle(requestId) : null;
  // The site's words as a company reads them on the job's page now, once the title's wait above has let the name check and
  // the summary line land (owner, 2026-12-02): read only, never held for a digest (it reads them again as it goes).
  const words = before?.record && before.access.listed
    ? await import("./jobSummaryLine").then(({ newJobEmailWords }) => newJobEmailWords(requestId)) : null;
  const result = await store.runTransaction(async (tx): Promise<AutoSendResult> => {
    const { record, access } = await loadCompanyJobAccess(requestId, undefined, tx);
    if (!record || !access.listed) return { sent: false, reason: "not_listed" };
    // Sent before, or no company to send to yet: the title is stored all the same (a changed description's new one).
    const storeTitle = () => settling ? storeSettledCompanyJobTitle(tx, jobRef, record, settling) : null;
    if (record[AUTO_SEND_FIELD]?.sentAtIso) { storeTitle(); return { sent: false, reason: "already_sent" }; }
    const approved = await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved"));
    const companies = approved.docs
      .map(doc => ({ id: doc.id, data: (doc.data() ?? {}) as RobotTeamAccessRecord }))
      // Only companies that may see jobs: approved, deployment, and the current Terms accepted. A company that has not
      // accepted gets no row, no email and is not counted; once it accepts, the job is in its library like any other.
      .filter(companyRowMaySeeJobs)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!companies.length) { storeTitle(); return { sent: false, reason: "no_companies" }; }
    // Reads first: each company's saved preference and suppression, its own offer when it chose only jobs that fit it, and
    // its digest of the day when it chose one email a day (owner-approved, 2026-11-30; finding C-18).
    const sentAtIso = now().toISOString();
    const fitJob = await pilotFitJobOf(record as Record<string, any>, access.details.taskFamily);
    const emailed: Array<{ id: string; email: string; revision: string | null; scope: NewJobEmailScope;
      digest: DigestHold | null }> = [];
    for (const company of companies) {
      const email = String(company.data.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const user = company.data.preferencesAccountUid
        ? (await tx.get(store.collection("users").doc(company.data.preferencesAccountUid))).data()?.updatePreferences : undefined;
      if (!companyWantsJobEmails(company.data, user)) continue;
      const suppression = (await tx.get(store.collection("email_suppressions").doc(email))).data();
      if (suppressedForJobAlerts(suppression)) continue;
      const choice = companyJobEmailChoice(company.data, user);
      // Only jobs that fit its offer: a job that fits none of its published offers gets no email (it is still in front
      // of the company on Find jobs); with no published offer it gets every job, and its email says why.
      let scope: NewJobEmailScope = "every";
      if (choice.jobs === "fits_offer") {
        const offers = companyPublishedOffers((await tx.get(store.collection(PILOT_OFFERS_COLLECTION).doc(company.id))).data(),
          company.id, company.data as unknown as Record<string, any>);
        if (offers.length && !anyOfferFits(offers, fitJob)) continue;
        scope = offers.length ? "fits" : "fits_no_offer";
      }
      const digest = choice.digest ? await readDigestHold(tx, company.id, sentAtIso) : null;
      emailed.push({ id: company.id, email, revision: typeof company.data.decidedAtIso === "string" ? company.data.decidedAtIso : null,
        scope, digest });
    }
    const jobUrl = companyJobUrl(requestId);
    const country = await countryOf(record);
    // The job's title as settled above, stored with the send (after every read), and how often it runs, as its page leads
    // with them (`rateInWords`); the category title when none could be settled (the site's identity could not be read).
    // An older job listed as its card only (`olderJobCard.ts`): its category title and none of its answers.
    const card = "card" in access && access.card === true;
    const title = storeTitle() ?? (card ? jobHeadline({ kind: null, object: null, actions: [], taskFamily: access.details.taskFamily,
      fallback: jobTitleForDisplay(access.details.title) })
      : companyJobHeadline(record, access.details.taskFamily, jobTitleForDisplay(access.details.title), null));
    const often = card ? [] : rateInWords(readJobFacts(record));
    // Whether the poster's email is verified, as the job's card and page say it (owner, 2026-12-02; `jobValidated.ts`).
    const posterEmailVerified = posterVerifiedForCompanies(record, "described" in access && access.described === true);
    for (const company of companies) {
      tx.set(jobRef.collection(COMPANY_SENDS_COLLECTION).doc(`system-${company.id}`), { schemaVersion: 1, companyId: company.id,
        sentAtIso, sentBy: "system", sentByEmail: null });
    }
    for (const company of emailed) {
      // One email a day instead: the job joins the company's digest of the day (`jobDigest.ts`), with the lines its own
      // email would carry; the digest goes once the day is over.
      if (company.digest) {
        holdForDigest(tx, company.digest, { jobId: requestId, kind: access.details.taskFamily, country, title, facts: often },
          company.scope === "fits");
        continue;
      }
      const message = newJobEmail({ to: company.email, jobUrl: jobEmailUrl(jobUrl, requestId, company), kind: access.details.taskFamily,
        country, title, facts: often, scope: company.scope, sentence: words?.sentence ?? null, summary: words?.summary ?? null,
        posterEmailVerified });
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(newJobAlertKey(requestId, company.id)), buildOutboxEntry({
        idempotencyKey: newJobAlertKey(requestId, company.id), requestId, kind: "robot_team_new_task", to: company.email,
        subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io",
        jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId: requestId, companyId: company.id } }));
    }
    tx.set(jobRef, { [AUTO_SEND_FIELD]: { schemaVersion: 1, sentAtIso, count: companies.length } }, { merge: true });
    return { sent: true, count: companies.length, emailed: emailed.filter(company => !company.digest).length, sentAtIso };
  });
  // The job is now in front of companies: if a deployment offer already fits it, the site is told once
  // (`siteOfferNotice.ts`). Best effort; it never throws into the send, and the sweep catches a lost call.
  if (result.sent) await import("./siteOfferNotice").then(({ queueSiteOfferNoticeSoon }) => queueSiteOfferNoticeSoon(requestId))
    .catch(error => logger.warn({ error, requestId }, "The offer-fits notice was not queued; the sweep will try again"));
  return result;
}

export type InternalTestSendResult =
  | { sent: true; sentAtIso: string; emailed: boolean }
  | { sent: false; reason: "store_unavailable" | "no_test_company" | "not_found" | "not_a_test_job" | "not_listed"
    | "already_sent"; closedReason?: string | null };

/**
 * Send one internal test job to Blueprint's internal test company (owner, 2026-11-25; `internalTestCompany.ts`), as the
 * automatic send does for one company: its `companySends` row (`system-<companyId>`) and its new-job email to the
 * internal test inbox, in one transaction, once. Only for the pair: the job must be an internal test job listed for that
 * company (`loadCompanyJobAccess` with `internalTestCompany`). The automatic send never sends a test job; this is called
 * by the signed internal route only. The email is decided again at dispatch (`jobAlertIsCurrent`, the outbox).
 */
export async function sendJobToInternalTestCompany(requestId: string, now: () => Date = () => new Date()): Promise<InternalTestSendResult> {
  if (!db) return { sent: false, reason: "store_unavailable" };
  const store = db;
  const { isInternalTestJob } = await import("./internalTestJob");
  const { loadInternalTestCompany } = await import("./internalTestCompany");
  const jobRef = store.collection("inboundRequests").doc(requestId);
  // The job's one title for companies, settled as for the automatic send (`companyJobTitle.ts`).
  const before = await loadCompanyJobAccess(requestId, undefined, undefined, { internalTestCompany: true }).catch(() => null);
  const settling = before?.record && before.access.listed ? await companyJobTitleToSettle(requestId) : null;
  return store.runTransaction(async (tx): Promise<InternalTestSendResult> => {
    const company = await loadInternalTestCompany(store, tx);
    if (!company) return { sent: false, reason: "no_test_company" };
    const { record, access } = await loadCompanyJobAccess(requestId, undefined, tx, { internalTestCompany: true });
    if (!record) return { sent: false, reason: "not_found" };
    if (!isInternalTestJob(record)) return { sent: false, reason: "not_a_test_job" };
    if (!access.listed) return { sent: false, reason: "not_listed", closedReason: access.reason };
    const sendRef = jobRef.collection(COMPANY_SENDS_COLLECTION).doc(`system-${company.id}`);
    const alertRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(newJobAlertKey(requestId, company.id));
    const [send, alert] = [await tx.get(sendRef), await tx.get(alertRef)];
    if (send.exists) return { sent: false, reason: "already_sent" };
    const email = String(company.record.email ?? "").trim().toLowerCase();
    const user = company.record.preferencesAccountUid
      ? (await tx.get(store.collection("users").doc(company.record.preferencesAccountUid))).data()?.updatePreferences : undefined;
    const suppression = (await tx.get(store.collection("email_suppressions").doc(email))).data();
    const emailed = !alert.exists && companyWantsJobEmails(company.record, user) && !suppressedForJobAlerts(suppression);
    const sentAtIso = now().toISOString();
    const country = await countryOf(record);
    const title = (settling ? storeSettledCompanyJobTitle(tx, jobRef, record, settling) : null)
      ?? companyJobHeadline(record, access.details.taskFamily, jobTitleForDisplay(access.details.title), null);
    tx.set(sendRef, { schemaVersion: 1, companyId: company.id, sentAtIso, sentBy: "system", sentByEmail: null });
    if (emailed) {
      const revision = typeof company.record.decidedAtIso === "string" ? company.record.decidedAtIso : null;
      const message = newJobEmail({ to: email, jobUrl: jobEmailUrl(companyJobUrl(requestId), requestId, { id: company.id, email, revision }),
        kind: access.details.taskFamily, country, title, facts: rateInWords(readJobFacts(record)) });
      tx.create(alertRef, buildOutboxEntry({ idempotencyKey: alertRef.id, requestId, kind: "robot_team_new_task", to: email,
        subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo,
        jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId: requestId, companyId: company.id } }));
    }
    return { sent: true, sentAtIso, emailed };
  });
}

/**
 * The job's page with this company's one-use sign-in link for it (owner, 2026-11-23): a company that is not signed in
 * is signed in on the way, and one that is goes straight to the job (`CompanyJob.tsx`). The link is bound to the
 * company's approved record and its decision, so a withdrawn or re-decided approval ends it.
 */
export function jobEmailUrl(jobUrl: string, jobId: string, company: { id: string; email: string; revision: string | null }): string {
  // Every email about a job lands on the company's response to it (`#your-response`; owner, 2026-11-30; X-8).
  if (!company.revision) return toSection(jobUrl, COMPANY_RESPONSE_SECTION);
  const token = createAccountSignInToken({ email: company.email, sourceId: company.id, revision: company.revision, job: jobId },
    JOB_EMAIL_SIGN_IN_TTL_SECONDS);
  return toSection(`${jobUrl}?link=${encodeURIComponent(token)}`, COMPANY_RESPONSE_SECTION);
}

/**
 * Find jobs with this company's one-use sign-in link (owner-approved, X-9, 2026-11-30), for its email about every job open
 * to it: bound to its approved record and its decision as `jobEmailUrl`'s link is, with no job, so the sign-in page returns
 * it to Find jobs (`next`). Plain sign-in with Find jobs next when the record has no decision to bind to.
 */
export function findJobsEmailUrl(company: { id: string; email: string; revision: string | null }): string {
  const findJobs = `${appOrigin()}/sign-in?next=%2Fcontact%2Frobot-team`;
  if (!company.revision) return findJobs;
  const token = createAccountSignInToken({ email: company.email, sourceId: company.id, revision: company.revision },
    JOB_EMAIL_SIGN_IN_TTL_SECONDS);
  return `${findJobs}&link=${encodeURIComponent(token)}`;
}

/** Best effort, for a caller at the moment a job may have become listed: never throws. */
export async function sendJobToCompaniesIfListed(requestId: string): Promise<AutoSendResult | null> {
  if (isPullRequestPreview()) return null;
  try { return await sendJobToApprovedCompanies(requestId); }
  catch (error) {
    logger.warn({ error, requestId }, "Automatic send did not run; the sweep will try again");
    return null;
  }
}

const OPEN_JOBS_PAGE = 200;

export const openJobsKey = (companyId: string) => `robot_team_open_jobs:${companyId}`;

/**
 * Once per company, right after it accepts the Terms (audit B-03): when a listed job was already sent before it could
 * see jobs, one email points it to Find jobs. It goes through the new-job email's own dispatch gate (`jobAlertIsCurrent`:
 * that job still listed, the company approved with the Terms accepted, job emails not turned off, not suppressed).
 * A job not yet sent is left to the send itself, which now includes this company. Best effort: never throws.
 */
export async function emailOpenJobsToCompany(companyId: string): Promise<boolean> {
  if (!db || isPullRequestPreview() || !/^[a-f0-9]{64}$/.test(companyId)) return false;
  const store = db;
  try {
    const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(openJobsKey(companyId));
    if ((await ref.get()).exists) return false;
    const company = (await store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get()).data() as RobotTeamAccessRecord | undefined;
    const email = String(company?.email ?? "").trim().toLowerCase();
    if (!company || !companyMaySeeJobs(company) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
    // Every page of shared jobs is read: a full first page of withdrawn or already-sent jobs must not hide an open one
    // behind it. Every job open to the company is named on the row (up to `OPEN_JOBS_ALERT_MAX_JOBS`), so the email
    // stands while any of them is still open (finding G-08).
    const jobIds: string[] = [];
    let after: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    while (jobIds.length < OPEN_JOBS_ALERT_MAX_JOBS) {
      let query = store.collection("inboundRequests")
        .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).orderBy("__name__").limit(OPEN_JOBS_PAGE);
      if (after) query = query.startAfter(after);
      const jobs = await query.get();
      for (const doc of jobs.docs) {
        if (!doc.data()?.[AUTO_SEND_FIELD]?.sentAtIso) continue;
        const sent = await doc.ref.collection(COMPANY_SENDS_COLLECTION).where("companyId", "==", companyId).limit(1).get();
        if (!sent.empty) continue;
        if ((await loadCompanyJobAccess(doc.id, doc.data())).access.listed) jobIds.push(doc.id);
        if (jobIds.length >= OPEN_JOBS_ALERT_MAX_JOBS) break;
      }
      if (jobs.docs.length < OPEN_JOBS_PAGE) break;
      after = jobs.docs[jobs.docs.length - 1];
    }
    const jobId = jobIds[0];
    if (!jobId) return false;
    const message = openJobsEmail({ to: email, findJobsUrl: findJobsEmailUrl({ id: companyId, email,
      revision: typeof company.decidedAtIso === "string" ? company.decidedAtIso : null }) });
    await ref.create(buildOutboxEntry({ idempotencyKey: ref.id, requestId: jobId, kind: "robot_team_new_task", to: email,
      subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io",
      jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId, companyId, jobIds } }));
    return true;
  } catch (error) {
    logger.warn({ error }, "Could not queue the open-jobs email for a company");
    return false;
  }
}

/** Where the sweep stopped last time, so every unsent job is examined in turn, whatever is ahead of it. */
export const AUTO_SEND_CURSOR_DOC = "automationState/companyAutoSendCursor";

/**
 * One sweep pass over one page of jobs shared under the current listing record, starting after the job the previous
 * pass stopped at and wrapping to the start at the end. Jobs that can never be sent (withdrawn, held, no sentence)
 * no longer fill the head of every pass: the cursor walks past them.
 */
export async function sweepAutomaticSends(pageSize = 100): Promise<{ examined: number; sent: number; wrapped: boolean }> {
  if (!db) return { examined: 0, sent: 0, wrapped: false };
  const cursorRef = db.doc(AUTO_SEND_CURSOR_DOC);
  const after = (await cursorRef.get()).data()?.after;
  let query = db.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).orderBy("__name__").limit(pageSize);
  if (typeof after === "string" && after) query = query.startAfter(after);
  const snapshot = await query.get();
  const wrapped = snapshot.docs.length < pageSize;
  const due = snapshot.docs.filter(doc => !doc.data()?.[AUTO_SEND_FIELD]?.sentAtIso);
  let sent = 0;
  for (const doc of due) {
    const result = await sendJobToCompaniesIfListed(doc.id);
    if (result?.sent) sent += 1;
  }
  await cursorRef.set({ after: wrapped ? null : snapshot.docs[snapshot.docs.length - 1].id, updatedAtIso: new Date().toISOString() });
  return { examined: due.length, sent, wrapped };
}

/**
 * The worker's sweep, on the automation leader lease, once a minute. The same pass queues any simulation-ready notice a
 * lost call left owed (`simulationReadyNotice.ts`), the site's one offer-fits notice (`siteOfferNotice.ts`), the older
 * jobs listed as their card and the one email asking an older job's site to agree to the current statement
 * (`olderJobCard.ts`, `olderJobAgreementEmail.ts`), the daily digests of new jobs (`jobDigest.ts`), and at most five owed
 * company website icons (`companyMark.ts`). The reminder of an unopened job link is gone (owner, 2026-12-02): a job is
 * listed as it is posted, so there is nothing to remind.
 */
export function startAutomaticSendWorker(options: { intervalMs?: number; lease?: AutomationLeaderLease } = {}) {
  // A pull request preview shares the production store and must never send anything.
  if (isPullRequestPreview()) return () => undefined;
  const lease = options.lease ?? createAutomationLeaderLease({ leaseName: "company-automatic-send-leader" });
  lease.start();
  let stopped = false, running = false, timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (stopped) return;
    if (!running && lease.isLeader()) {
      running = true;
      try {
        await sweepAutomaticSends();
        await import("./simulationReadyNotice").then(({ sweepSimulationReadyNotices }) => sweepSimulationReadyNotices())
          .catch(error => logger.warn({ err: error }, "Simulation-ready notice sweep failed; it will retry"));
        // A simulation a company asked for that can no longer be built: each company that asked is told once (owner, 2026-12-02).
        await import("./simulationReadyNotice").then(({ sweepSimulationNotBuiltNotices }) => sweepSimulationNotBuiltNotices())
          .catch(error => logger.warn({ err: error }, "Simulation-not-built notice sweep failed; it will retry"));
        await import("./siteOfferNotice").then(({ sweepSiteOfferNotices }) => sweepSiteOfferNotices())
          .catch(error => logger.warn({ err: error }, "Offer-fits notice sweep failed; it will retry"));
        // Older jobs (owner, 2026-12-02): those whose own agreement covered a card are listed as it, once a day at most
        // (`olderJobCard.ts`); then the sites of the rest, and of the cards with a video, are asked once to agree to the
        // current statement (`olderJobAgreementEmail.ts`).
        await import("./olderJobCard").then(({ sweepOlderJobCards }) => sweepOlderJobCards())
          .catch(error => logger.warn({ err: error }, "Older job card sweep failed; it will retry"));
        await import("./olderJobAgreementEmail").then(({ sweepOlderJobAgreementEmails }) => sweepOlderJobAgreementEmails())
          .catch(error => logger.warn({ err: error }, "Older job agreement email sweep failed; it will retry"));
        // The "video added" emails a described job still owes the companies that asked for one (`videoAsks.ts`).
        await import("./videoAsks").then(({ sweepVideoAddedNotices }) => sweepVideoAddedNotices())
          .catch(error => logger.warn({ err: error }, "Video-added notice sweep failed; it will retry"));
        // The daily digests of new jobs whose day is over (owner-approved, 2026-11-30; `jobDigest.ts`).
        await import("./jobDigest").then(({ sweepJobDigests }) => sweepJobDigests())
          .catch(error => logger.warn({ err: error }, "Job digest sweep failed; it will retry"));
        // A deployment company's own website icon, owed since its offer was published (`companyMark.ts`).
        await import("./companyMark").then(({ sweepCompanyMarks }) => sweepCompanyMarks())
          .catch(error => logger.warn({ err: error }, "Company icon sweep failed; it will retry"));
        await recordWorkerLoopPass("automatic-send");
      }
      catch (error) { logger.error({ err: error }, "Automatic send sweep failed; it will retry"); }
      finally { running = false; }
    }
    if (!stopped) { timer = setTimeout(run, options.intervalMs ?? 60_000); timer.unref?.(); }
  };
  timer = setTimeout(run, 20_000); timer.unref?.();
  return () => { stopped = true; if (timer) clearTimeout(timer); void lease.stop(); };
}
