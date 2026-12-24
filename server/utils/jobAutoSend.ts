/**
 * The automatic send (package E, E4; owner, 2026-11-12: every step is automatic).
 *
 * When a job first becomes listed (`teamJobAccess(record).listed`, the whole E2 rule), the send (finding E3, 2026-12-02: in
 * turns, so it holds at a thousand companies as at six):
 * - one small transaction marks the job as being sent (`company_auto_send_fanout`) with its title for companies, settled
 *   as before; then the approved companies go in id order, at most `AUTO_SEND_CHUNK` a turn, each turn its own transaction
 *   that reads the job again (a job withdrawn or held meanwhile stops the send there) and moves the job's mark past the
 *   last company it did. A send cut off (a restart, an error) goes on from that mark on the next call or pass, and each
 *   row and email has its fixed id (the email is created, never overwritten), so no company is sent or emailed twice.
 *   Each turn:
 * - records one `companySends` row per approved deployment company, `sentBy: "system"`, id `system-<companyId>`;
 * - queues the new-job email (kind `robot_team_new_task`) to each of those companies that has not turned job emails
 *   off and is not suppressed (`companyWantsJobEmails`, owner 2026-11-20); the dispatch gate (`jobAlertIsCurrent`) re-checks listing, approval, preference and suppression;
 *   by the company's choice in Settings (owner-approved, 2026-11-30; finding C-18, `companyJobEmailChoice`), only a job that
 *   fits one of its published deployment offers on paper (every job while it has none, and its email says why), or only a
 *   job that matches its job preferences (2026-12-14, `jobPreferences.ts`; every job while it has none saved), and held
 *   for its one email a day instead (`jobDigest.ts`);
 * The site gets no email of its own here: its job link email already said where the job goes (to approved deployment
 *   companies once posted), and how to stop (ledger AL38, 2026-11-23).
 * - after the last turn, writes `company_auto_send = { schemaVersion: 1, sentAtIso, count }` on the job, so it happens once
 *   (`sentAtIso`: when the send began; `count`: the companies that could see jobs when their turn came).
 * A job with no approved deployment company yet is left for a later pass. A company that accepts the Terms after a job
 * was sent sees it in its library and gets ONE email about the jobs open to it (`emailOpenJobsToCompany`, audit B-03).
 * A worker sweep catches any moment that was missed. A job it cannot send yet is looked at again after 1, 2, 5 and 15
 * minutes, then hourly (`company_auto_send_check`), not every minute; what could change the answer sends it at once.
 *
 * Nothing identifying the site is written here: the email carries the job's one title for companies (`companyJobTitle.ts`),
 * the kind of job, the country, the job's link and (owner, 2026-12-02) the summary's chips and the description's first
 * lines exactly as a company reads them on the job's page after the name check (`newJobEmailWords`), none until then.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { isMissingIndexError } from "./firestoreMissingIndex";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { COMPANY_SENDS_COLLECTION, companyJobUrl } from "./jobCompanies";
import { companyMaySeeJobs } from "./companyTerms";
import { newJobEmail, openJobsEmail, type NewJobEmailScope } from "./robotTeamAccessEmails";
import { ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { approvedCompanyRows, forgetApprovedCompanies } from "./approvedCompanies";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { companyJobHeadline, countryOf } from "./companyJobPage";
import { companyJobTitleToSettle, storeSettledCompanyJobTitle } from "./companyJobTitle";
import { readJobFacts } from "./jobFacts";
import { posterVerifiedForCompanies } from "./jobValidated";
import { jobHeadline, rateInWords } from "../../client/src/lib/companyJobPage";
import type { JobSummaryFields } from "../../client/src/lib/jobSummaryLine";
import { jobTitleForDisplay } from "../../client/src/types/taskBrowse";
import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
import { companyJobEmailChoice, companyWantsJobEmails, NEW_JOB_ALERT_SCHEMA, newJobAlertKey, OPEN_JOBS_ALERT_MAX_JOBS,
  suppressedForJobAlerts } from "./newJobAlerts";
import { companyPublishedOffers, PILOT_OFFERS_COLLECTION, pilotFitJobOf } from "./pilotOffers";
import { anyOfferFits } from "./companyOffers";
import { jobMatchesPreferences, type PreferenceJob } from "../../client/src/lib/jobPreferences";
import { preferenceJobOf, statedJobPreferencesOf } from "./jobPreferences";
import { holdForDigest, readDigestHold, type DigestHold } from "./jobDigest";
import { createAutomationLeaderLease, type AutomationLeaderLease } from "./automationLeaderLease";
import { createAccountSignInToken, JOB_EMAIL_SIGN_IN_TTL_SECONDS } from "./request-review-auth";
import { recordWorkerLoopPass } from "./workerHeartbeat";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "./emailLayout";
import { COMPANY_RESPONSE_SECTION, toSection } from "../../client/src/lib/jobPageSections";
import { appOrigin } from "./appOrigin";

export const AUTO_SEND_FIELD = "company_auto_send";
/**
 * A send under way: `{ schemaVersion: 1, sentAtIso, after, count, emailed }`, when it began, the last company whose turn
 * is done (null before the first), and the companies sent to and emailed so far. Cleared when the job is sent.
 */
export const AUTO_SEND_FANOUT_FIELD = "company_auto_send_fanout";
/**
 * When the sweep looks at a job not sent yet again: `{ schemaVersion: 1, nextAtMs, checkedAtMs, checks, reason }`. A job
 * the sweep could not send (not listed yet, no company yet) is put off a step further each time (`AUTO_SEND_CHECK_STEPS_MS`);
 * a call from anything that could change the answer starts the steps again. A job not sent that has none (from before
 * this field, or never looked at) counts as due now: the sweep's walk finds it. Cleared when the job is sent.
 */
export const AUTO_SEND_CHECK_FIELD = "company_auto_send_check";
/** The most companies one turn of a send takes: two writes each at most, well inside a transaction's limits. */
export const AUTO_SEND_CHUNK = 200;
/** How long a job that could not be sent waits before the sweep looks again: 1, 2, 5, 15, then every 60 minutes. */
export const AUTO_SEND_CHECK_STEPS_MS: readonly number[] = [1, 2, 5, 15, 60].map(minutes => minutes * 60_000);
/** After the walk has been round every shared job, it rests this long before the next round. */
export const AUTO_SEND_WALK_REST_MS = 15 * 60_000;

export type AutoSendResult =
  | { sent: true; count: number; emailed: number; sentAtIso: string }
  | { sent: false; reason: "not_listed" | "already_sent" | "no_companies" | "store_unavailable" };

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";


/** Whether a robotTeamAccess row is one the automatic send would send to: a valid id and `companyMaySeeJobs`. */
const companyRowMaySeeJobs = (row: { id: string; data: Readonly<RobotTeamAccessRecord> }) =>
  /^[a-f0-9]{64}$/.test(row.id) && companyMaySeeJobs(row.data);

/**
 * Whether at least one approved deployment company may see jobs right now, by the same rule the automatic send uses.
 * The site's job page says its job is posted only when this holds. Every page view asks, so it is answered from the
 * approved companies as read at most a minute ago (`approvedCompanies.ts`), yes or no; this process reads them again as
 * soon as it records a decision or a company's Terms, so the page says posted at its next read after a company accepts.
 * An email's words (`confirmNo`) take a yes so, and read a no again, so an email never says that no company can see the
 * job once one can (G-9).
 */
export async function anyCompanyMaySeeJobs(options: { nowMs?: number; confirmNo?: boolean } = {}): Promise<boolean> {
  if (!db) return false;
  if ((await approvedCompanyRows(options.nowMs)).some(companyRowMaySeeJobs)) return true;
  if (!options.confirmNo) return false;
  forgetApprovedCompanies();
  return (await approvedCompanyRows(options.nowMs)).some(companyRowMaySeeJobs);
}
/** For tests: forget the approved companies as read. */
export function resetAnyCompanyMaySeeJobsCache() { forgetApprovedCompanies(); }

type Data = Record<string, any>;
type FanOut = { schemaVersion: 1; sentAtIso: string; after: string | null; count: number; emailed: number };
type Check = { schemaVersion: 1; nextAtMs: number; checkedAtMs: number; checks: number; reason: string };
type PlannedEmail = { id: string; email: string; revision: string | null; scope: NewJobEmailScope; digest: DigestHold | null };
/** What one call of the send carries from its claim to its turns: the job's lines, read once, as one email reads them. */
type SendRun = { requestId: string; jobRef: FirebaseFirestore.DocumentReference; rowsAtIso: string; title: string;
  kind: string; country: string | null; often: string[]; fitJob: Awaited<ReturnType<typeof pilotFitJobOf>>; preferenceJob: PreferenceJob;
  sweep: boolean; now: () => Date; sentence: string | null; summary: JobSummaryFields | null; posterEmailVerified: boolean | null };
type Turn = { next: string } | { done: { count: number; emailed: number; sentAtIso: string } }
  | { stopped: "not_listed" | "already_sent" | "no_companies" };

const wholeCount = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0;
function fanOutOf(record: Data | null | undefined): FanOut | null {
  const value = record?.[AUTO_SEND_FANOUT_FIELD];
  if (!value || typeof value !== "object" || typeof value.sentAtIso !== "string" || !value.sentAtIso) return null;
  return { schemaVersion: 1, sentAtIso: value.sentAtIso, after: typeof value.after === "string" && value.after ? value.after : null,
    count: wholeCount(value.count), emailed: wholeCount(value.emailed) };
}
function checkOf(record: Data | null | undefined): Check | null {
  const value = record?.[AUTO_SEND_CHECK_FIELD];
  if (!value || typeof value !== "object" || !Number.isFinite(value.nextAtMs)) return null;
  return { schemaVersion: 1, nextAtMs: Number(value.nextAtMs), checkedAtMs: Number(value.checkedAtMs) || 0,
    checks: Math.min(wholeCount(value.checks), AUTO_SEND_CHECK_STEPS_MS.length - 1), reason: String(value.reason ?? "") };
}
/** The further of two companies a send has reached (company ids are plain hex, ordered as Firestore orders them). */
const furtherOf = (a: string | null, b: string | null) => !a ? b : !b ? a : a > b ? a : b;

/**
 * In the caller's transaction, after its reads: when the sweep looks at this job again, for a job not sent yet that is
 * shared under the current listing record (the jobs the sweep walks). From the sweep, one step further than last time;
 * from anything else (the site's proof, its words, its statement, its video, Fullshift showing it again), the first step.
 */
function scheduleCheck(tx: FirebaseFirestore.Transaction, ref: FirebaseFirestore.DocumentReference, record: Data, reason: string,
  atMs: number, sweep: boolean) {
  if (record[AUTO_SEND_FIELD]?.sentAtIso || record.public_task_listing?.consentVersion !== JOB_SHARED_LISTING_VERSION) return;
  const prior = checkOf(record);
  const checks = sweep && prior ? Math.min(prior.checks + 1, AUTO_SEND_CHECK_STEPS_MS.length - 1) : 0;
  tx.set(ref, { [AUTO_SEND_CHECK_FIELD]: { schemaVersion: 1, nextAtMs: atMs + AUTO_SEND_CHECK_STEPS_MS[checks], checkedAtMs: atMs,
    checks, reason } satisfies Check }, { merge: true });
}

/**
 * One company's new-job email, read in the turn's transaction: none when its address is unusable, it turned job emails
 * off, it is suppressed, or it chose only jobs that fit its offer and this one fits none of its published offers (with no
 * published offer it gets every job, and its email says why), or (2026-12-14) it chose only jobs that match its job
 * preferences and this one does not (with none saved it gets every job, and its email says why); held for its digest of
 * the day when it chose one email a day (owner-approved, 2026-11-30; finding C-18). Reads only.
 */
async function plannedEmail(tx: FirebaseFirestore.Transaction, store: FirebaseFirestore.Firestore,
  company: { id: string; data: RobotTeamAccessRecord }, run: Pick<SendRun, "fitJob" | "preferenceJob">,
  atIso: string): Promise<PlannedEmail | null> {
  const { fitJob } = run;
  const email = String(company.data.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const account = company.data.preferencesAccountUid
    ? (await tx.get(store.collection("users").doc(company.data.preferencesAccountUid))).data() : undefined;
  const user = account?.updatePreferences;
  if (!companyWantsJobEmails(company.data, user)) return null;
  const suppression = (await tx.get(store.collection("email_suppressions").doc(email))).data();
  if (suppressedForJobAlerts(suppression)) return null;
  const choice = companyJobEmailChoice(company.data, user);
  // Only jobs that fit its offer: a job that fits none of its published offers gets no email (it is still in front
  // of the company on Find jobs); with no published offer it gets every job, and its email says why.
  let scope: NewJobEmailScope = "every";
  if (choice.jobs === "fits_offer") {
    const offers = companyPublishedOffers((await tx.get(store.collection(PILOT_OFFERS_COLLECTION).doc(company.id))).data(),
      company.id, company.data as unknown as Record<string, any>);
    if (offers.length && !anyOfferFits(offers, fitJob)) return null;
    scope = offers.length ? "fits" : "fits_no_offer";
  }
  // Only jobs that match its job preferences, read from its own account record: none saved, every job, and its email says why.
  if (choice.jobs === "fits_preferences") {
    const preferences = statedJobPreferencesOf(account);
    if (preferences && !jobMatchesPreferences(preferences, run.preferenceJob)) return null;
    scope = preferences ? "matches_preferences" : "no_preferences";
  }
  const digest = choice.digest ? await readDigestHold(tx, company.id, atIso) : null;
  return { id: company.id, email, revision: typeof company.data.decidedAtIso === "string" ? company.data.decidedAtIso : null,
    scope, digest };
}

/**
 * One turn of a send, in its own transaction: the job read again (still listed, not sent, still being sent), the next
 * `AUTO_SEND_CHUNK` approved companies after the furthest point any call has reached, and for each that may see jobs its
 * send row and its email (or its digest line), with the job's mark moved past them in the same commit. The last turn
 * writes `company_auto_send`; a send that found no company at all is undone (nothing was written) and put off.
 */
async function sendTurn(store: FirebaseFirestore.Firestore, run: SendRun, reached: string | null): Promise<Turn> {
  return store.runTransaction(async (tx): Promise<Turn> => {
    const { record, access } = await loadCompanyJobAccess(run.requestId, undefined, tx);
    const at = run.now();
    if (!record || !access.listed) {
      if (record) scheduleCheck(tx, run.jobRef, record, "not_listed", at.getTime(), run.sweep);
      return { stopped: "not_listed" };
    }
    if (record[AUTO_SEND_FIELD]?.sentAtIso) return { stopped: "already_sent" };
    // Gone only when another call found no company to send to and undid the send: nothing was sent.
    const fanOut = fanOutOf(record);
    if (!fanOut) return { stopped: "no_companies" };
    const after = furtherOf(fanOut.after, reached);
    let query = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved").orderBy("__name__")
      .limit(AUTO_SEND_CHUNK);
    if (after) query = query.startAfter(after);
    const page = await tx.get(query);
    const companies = page.docs
      .map(doc => ({ id: doc.id, data: (doc.data() ?? {}) as RobotTeamAccessRecord }))
      // Only companies that may see jobs: approved, deployment, and the current Terms accepted. A company that has not
      // accepted gets no row, no email and is not counted; once it accepts, the job is in its library like any other.
      .filter(companyRowMaySeeJobs);
    // Reads first: each company's saved preference and suppression, its own offer when it chose only jobs that fit it, and
    // its digest of the day (the day of this turn) when it chose one email a day.
    const emailed = (await Promise.all(companies.map(company => plannedEmail(tx, store, company, run, at.toISOString()))))
      .filter((company): company is PlannedEmail => company !== null);
    for (const company of companies) {
      tx.set(run.jobRef.collection(COMPANY_SENDS_COLLECTION).doc(`system-${company.id}`), { schemaVersion: 1, companyId: company.id,
        sentAtIso: run.rowsAtIso, sentBy: "system", sentByEmail: null });
    }
    for (const company of emailed) {
      // One email a day instead: the job joins the company's digest of the day (`jobDigest.ts`), with the lines its own
      // email would carry; the digest goes once the day is over.
      if (company.digest) {
        holdForDigest(tx, company.digest, { jobId: run.requestId, kind: run.kind, country: run.country, title: run.title,
          facts: run.often }, company.scope === "fits", company.scope === "matches_preferences");
        continue;
      }
      const message = newJobEmail({ to: company.email, jobUrl: jobEmailUrl(companyJobUrl(run.requestId), run.requestId, company),
        kind: run.kind, country: run.country, title: run.title, facts: run.often, scope: company.scope, sentence: run.sentence,
        summary: run.summary, posterEmailVerified: run.posterEmailVerified });
      // Created, never overwritten: a turn done twice would fail here rather than email anyone again.
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(newJobAlertKey(run.requestId, company.id)), buildOutboxEntry({
        idempotencyKey: newJobAlertKey(run.requestId, company.id), requestId: run.requestId, kind: "robot_team_new_task",
        to: company.email, subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io",
        jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId: run.requestId, companyId: company.id } }));
    }
    const sent = fanOut.count + companies.length;
    const mailed = fanOut.emailed + emailed.filter(company => !company.digest).length;
    const last = page.docs.length ? page.docs[page.docs.length - 1].id : after;
    if (page.docs.length < AUTO_SEND_CHUNK) {
      if (!sent) {
        tx.set(run.jobRef, { [AUTO_SEND_FANOUT_FIELD]: null }, { merge: true });
        scheduleCheck(tx, run.jobRef, record, "no_companies", at.getTime(), run.sweep);
        return { stopped: "no_companies" };
      }
      tx.set(run.jobRef, { [AUTO_SEND_FIELD]: { schemaVersion: 1, sentAtIso: fanOut.sentAtIso, count: sent },
        [AUTO_SEND_FANOUT_FIELD]: null, [AUTO_SEND_CHECK_FIELD]: null }, { merge: true });
      return { done: { count: sent, emailed: mailed, sentAtIso: fanOut.sentAtIso } };
    }
    // Kept after every turn, one that found no company able to see jobs too: a company that agrees once it is passed is
    // told by the open-jobs email, which reads how far the send has got (`emailOpenJobsToCompany`).
    tx.set(run.jobRef, { [AUTO_SEND_FANOUT_FIELD]: { ...fanOut, after: last, count: sent, emailed: mailed } satisfies FanOut },
      { merge: true });
    return { next: last! };
  });
}

/**
 * Send one job to every approved deployment company, once. Idempotent: a call after the send finds the marker and does
 * nothing; a call during a send, or after one was cut off, takes the send on from where it stands. `options.sweep`: the
 * call is the sweep's, so a job it cannot send is put off one step further.
 */
export async function sendJobToApprovedCompanies(requestId: string, now: () => Date = () => new Date(),
  options: { sweep?: boolean } = {}): Promise<AutoSendResult> {
  if (!db) return { sent: false, reason: "store_unavailable" };
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(requestId);
  const sweep = options.sweep === true;
  // The job's one title for companies (owner-approved 2026-11-30, C2-2, X2-6; `companyJobTitle.ts`): the brief's title once
  // its words are cleared by the name check, else the summary line, else the category title, settled now and stored with
  // the send, so the email, the digest, the card, the page and every later email name the job the same way. A brief
  // still being written, the name check and the summary line are waited for a few seconds each. Already settled for this
  // description: nothing is waited for (a changed description is settled here again, as the site's change calls the send).
  const before = await loadCompanyJobAccess(requestId).catch(() => null);
  const settling = before?.record && before.access.listed ? await companyJobTitleToSettle(requestId) : null;
  // No company may see jobs yet (the shared read of the approved companies, `approvedCompanies.ts`): there is nothing to
  // send, so nothing is claimed. Only the title is stored, as before the send went in turns, and a sweep's look puts the
  // job off; any other call writes nothing more, since a company that accepts the Terms wakes every waiting job
  // (`wakeAutomaticSends`). Claiming a send and undoing it wrote the job document twice on every answer the site gave,
  // while its brief's spend holds were reading that document, and their transactions were retried for seconds (CI on
  // main, 2026-12-03: the brief landed after the quick questions stopped waiting for it).
  // A cached "no" is read again (`confirmNo`): a company may have accepted the Terms in another process a moment ago.
  if (!(await anyCompanyMaySeeJobs({ confirmNo: true }))) {
    let listed = false;
    if (settling || sweep) await store.runTransaction(async tx => {
      const { record, access } = await loadCompanyJobAccess(requestId, undefined, tx);
      listed = access.listed;
      if (!record) return;
      if (listed && settling && !record[AUTO_SEND_FIELD]?.sentAtIso) storeSettledCompanyJobTitle(tx, jobRef, record, settling);
      if (sweep) scheduleCheck(tx, jobRef, record, listed ? "no_companies" : "not_listed", now().getTime(), true);
    });
    else listed = Boolean(before?.access.listed);
    return { sent: false, reason: listed ? "no_companies" : "not_listed" };
  }
  // The site's words as a company reads them on the job's page now, once the title's wait above has let the name check and
  // the summary line land (owner, 2026-12-02): read only, never held for a digest (it reads them again as it goes).
  const words = before?.record && before.access.listed
    ? await import("./jobSummaryLine").then(({ newJobEmailWords }) => newJobEmailWords(requestId)) : null;
  // The claim: a small transaction that marks the job as being sent, with its title, before any company's turn.
  const claim = await store.runTransaction(async (tx): Promise<{ result: AutoSendResult } | { run: SendRun }> => {
    const { record, access } = await loadCompanyJobAccess(requestId, undefined, tx);
    const at = now();
    if (!record || !access.listed) {
      if (record) scheduleCheck(tx, jobRef, record, "not_listed", at.getTime(), sweep);
      return { result: { sent: false, reason: "not_listed" } };
    }
    // Sent before, or no company to send to yet: the title is stored all the same (a changed description's new one).
    const storeTitle = () => settling ? storeSettledCompanyJobTitle(tx, jobRef, record, settling) : null;
    if (record[AUTO_SEND_FIELD]?.sentAtIso) {
      storeTitle();
      if (record[AUTO_SEND_CHECK_FIELD] || record[AUTO_SEND_FANOUT_FIELD])
        tx.set(jobRef, { [AUTO_SEND_CHECK_FIELD]: null, [AUTO_SEND_FANOUT_FIELD]: null }, { merge: true });
      return { result: { sent: false, reason: "already_sent" } };
    }
    const fitJob = await pilotFitJobOf(record as Record<string, any>, access.details.taskFamily);
    const country = await countryOf(record);
    // The job's title as settled above, stored with the send, and how often it runs, as its page leads with them
    // (`rateInWords`); the category title when none could be settled (the site's identity could not be read). An older job
    // listed as its card only (`olderJobCard.ts`): its category title and none of its answers.
    const card = "card" in access && access.card === true;
    const title = storeTitle() ?? (card ? jobHeadline({ kind: null, object: null, actions: [], taskFamily: access.details.taskFamily,
      fallback: jobTitleForDisplay(access.details.title) })
      : companyJobHeadline(record, access.details.taskFamily, jobTitleForDisplay(access.details.title), null));
    const atIso = at.toISOString();
    const fanOut = fanOutOf(record) ?? { schemaVersion: 1, sentAtIso: atIso, after: null, count: 0, emailed: 0 };
    // Looked at again in a minute if this call is cut off before its last turn.
    tx.set(jobRef, { [AUTO_SEND_FANOUT_FIELD]: fanOut, [AUTO_SEND_CHECK_FIELD]: { schemaVersion: 1,
      nextAtMs: at.getTime() + AUTO_SEND_CHECK_STEPS_MS[0], checkedAtMs: at.getTime(), checks: checkOf(record)?.checks ?? 0,
      reason: "sending" } satisfies Check }, { merge: true });
    return { run: { requestId, jobRef, rowsAtIso: atIso, title, kind: access.details.taskFamily, country,
      often: card ? [] : rateInWords(readJobFacts(record)), fitJob, preferenceJob: preferenceJobOf(record, fitJob), sweep, now,
      // The job's first lines and chips (the screened words), and whether its poster's email is verified, as the job's card and
      // page say it (owner, 2026-12-02; `jobValidated.ts`), the same for every company's email of this send.
      sentence: words?.sentence ?? null, summary: words?.summary ?? null,
      posterEmailVerified: posterVerifiedForCompanies(record, "described" in access && access.described === true) } };
  });
  if ("result" in claim) return claim.result;
  let reached: string | null = null;
  let result: AutoSendResult;
  for (;;) {
    const turn = await sendTurn(store, claim.run, reached);
    if ("next" in turn) { reached = turn.next; continue; }
    result = "done" in turn ? { sent: true, ...turn.done } : { sent: false, reason: turn.stopped };
    break;
  }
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
 * Send one internal test job to Fullshift's internal test company (owner, 2026-11-25; `internalTestCompany.ts`), as the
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

/**
 * Best effort, for a caller at the moment a job may have become listed: never throws. `options.sweep`: the sweep's own
 * call (a job it cannot send is put off one step further; one whose look failed too, so it does not take a place on
 * every pass).
 */
export async function sendJobToCompaniesIfListed(requestId: string, options: { sweep?: boolean } = {}): Promise<AutoSendResult | null> {
  if (isPullRequestPreview()) return null;
  try { return await sendJobToApprovedCompanies(requestId, undefined, options); }
  catch (error) {
    logger.warn({ error, requestId }, "Automatic send did not run; the sweep will try again");
    if (options.sweep && db) {
      const store = db, ref = store.collection("inboundRequests").doc(requestId);
      await store.runTransaction(async tx => {
        const record = (await tx.get(ref)).data();
        if (record) scheduleCheck(tx, ref, record, "failed", Date.now(), true);
      }).catch(() => undefined);
    }
    return null;
  }
}

/**
 * A company may see jobs from now (it accepted the Terms): every job still waiting is looked at on the sweep's next pass,
 * not at its own next look. One write; never throws.
 */
export async function wakeAutomaticSends(atMs = Date.now()): Promise<void> {
  if (!db || isPullRequestPreview()) return;
  await db.doc(AUTO_SEND_CURSOR_DOC).set({ wakeAtMs: atMs }, { merge: true })
    .catch(error => logger.warn({ error }, "Could not ask the sweep to look at the waiting jobs; each is looked at in turn"));
}

const OPEN_JOBS_PAGE = 200;

export const openJobsKey = (companyId: string) => `robot_team_open_jobs:${companyId}`;

/**
 * The ids of the jobs already sent to a company: one collection-group read (`companySends.companyId`,
 * firestore.indexes.json) instead of one query per shared job. Null until that index is built; the caller then reads
 * each job's own sends.
 */
async function jobsSentToCompany(store: FirebaseFirestore.Firestore, companyId: string): Promise<Set<string> | null> {
  try {
    const snapshot = await store.collectionGroup(COMPANY_SENDS_COLLECTION).where("companyId", "==", companyId).select().get();
    const jobIds = new Set<string>();
    for (const doc of snapshot.docs) {
      const parts = doc.ref.path.split("/");
      if (parts.length === 4 && parts[0] === "inboundRequests" && parts[2] === COMPANY_SENDS_COLLECTION) jobIds.add(parts[1]);
    }
    return jobIds;
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;
    logger.warn({ error }, "The companySends.companyId collection-group index is not built yet; each job's sends are read in turn");
    return null;
  }
}

/**
 * Once per company, right after it accepts the Terms (audit B-03): when a listed job was already sent before it could
 * see jobs, one email points it to Find jobs. It goes through the new-job email's own dispatch gate (`jobAlertIsCurrent`:
 * that job still listed, the company approved with the Terms accepted, job emails not turned off, not suppressed).
 * A job not yet sent is left to the send itself, which now includes this company; but a send under way that has already
 * passed this company's id will not come back for it, so that job counts as sent. Best effort: never throws.
 */
export async function emailOpenJobsToCompany(companyId: string): Promise<boolean> {
  if (!db || isPullRequestPreview() || !/^[a-f0-9]{64}$/.test(companyId)) return false;
  const store = db;
  try {
    // A job not yet sent waits for the send itself, which now includes this company: the sweep looks at it next pass.
    await wakeAutomaticSends();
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
      const passed = jobs.docs.filter(doc => doc.data()?.[AUTO_SEND_FIELD]?.sentAtIso
        // Company ids in the order the send walks them (`furtherOf`).
        || (fanOutOf(doc.data())?.after ?? "") >= companyId);
      // Its sends are read after the jobs, so a turn that took it in just now is seen and the job is not named twice.
      const sentJobs = passed.length ? await jobsSentToCompany(store, companyId) : null;
      for (const doc of passed) {
        if (sentJobs ? sentJobs.has(doc.id)
          : !(await doc.ref.collection(COMPANY_SENDS_COLLECTION).where("companyId", "==", companyId).limit(1).get()).empty) continue;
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

/**
 * The sweep's state: where its walk stopped last time (`after`), so every shared job is walked in turn whatever is ahead
 * of it; when the walk may start its next round (`restUntilMs`); and the last time a company newly could see jobs
 * (`wakeAtMs`, `wakeAutomaticSends`) with how far the sweep has answered it (`wokenThroughMs`).
 */
export const AUTO_SEND_CURSOR_DOC = "automationState/companyAutoSendCursor";
const NEXT_CHECK_PATH = `${AUTO_SEND_CHECK_FIELD}.nextAtMs`;
const CHECKED_PATH = `${AUTO_SEND_CHECK_FIELD}.checkedAtMs`;

/**
 * One sweep pass. Each query is on one field, so Firestore's automatic single-field indexes serve it (no composite to
 * deploy). It sends, at most `pageSize` each:
 * - the jobs whose next look is due (`company_auto_send_check.nextAtMs`): a job put off is not read at all until then;
 * - after a company newly could see jobs, every job last looked at before then, once;
 * - the walk: one page of jobs shared under the current listing record, after the job the previous page stopped at,
 *   wrapping to the start at the end, looking only at jobs neither sent nor ever looked at (every job from before this
 *   field, a job whose first call was lost). Jobs that can never be sent (withdrawn, held, no sentence) no longer fill the
 *   head of every pass: the cursor walks past them. After each round the walk rests `AUTO_SEND_WALK_REST_MS`.
 * `options.asOfMs`: the pass as if it ran then (the local test harness looks at every waiting job at once).
 */
export async function sweepAutomaticSends(pageSize = 100, options: { asOfMs?: number } = {}):
  Promise<{ examined: number; sent: number; wrapped: boolean }> {
  if (!db) return { examined: 0, sent: 0, wrapped: false };
  const store = db;
  const asOfMs = options.asOfMs ?? Date.now();
  const cursorRef = store.doc(AUTO_SEND_CURSOR_DOC);
  const cursor = (await cursorRef.get()).data() ?? {};
  const jobs = store.collection("inboundRequests");
  const ids = new Set<string>();
  const wakeAtMs = Number(cursor.wakeAtMs) || 0;
  let wokenThroughMs = Number(cursor.wokenThroughMs) || 0;
  // Should Firestore ever refuse a query on the stored times, the pass walks as it did before them: every page, every job
  // not sent whose look is due or was never taken.
  let scan = false;
  try {
    const due = await jobs.where(NEXT_CHECK_PATH, "<=", asOfMs).orderBy(NEXT_CHECK_PATH).limit(pageSize).get();
    for (const doc of due.docs) ids.add(doc.id);
    if (wakeAtMs > wokenThroughMs) {
      const woken = await jobs.where(CHECKED_PATH, "<=", wakeAtMs).orderBy(CHECKED_PATH).limit(pageSize).get();
      for (const doc of woken.docs) ids.add(doc.id);
      if (woken.docs.length < pageSize) wokenThroughMs = wakeAtMs;
    }
  } catch (error) {
    logger.warn({ error }, "The automatic send's query on its next looks failed; this pass walks every shared job instead");
    scan = true;
  }
  const after = typeof cursor.after === "string" && cursor.after ? cursor.after : null;
  const walk = scan || after !== null || !(Number(cursor.restUntilMs) > asOfMs);
  let wrapped = false, reached = after;
  if (walk) {
    let query = jobs.where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).orderBy("__name__").limit(pageSize);
    if (after) query = query.startAfter(after);
    const snapshot = await query.get();
    wrapped = snapshot.docs.length < pageSize;
    for (const doc of snapshot.docs) {
      const check = checkOf(doc.data());
      if (!doc.data()?.[AUTO_SEND_FIELD]?.sentAtIso && (!check || (scan && check.nextAtMs <= asOfMs))) ids.add(doc.id);
    }
    reached = wrapped ? null : snapshot.docs[snapshot.docs.length - 1].id;
  }
  let sent = 0;
  for (const id of ids) {
    const result = await sendJobToCompaniesIfListed(id, { sweep: true });
    if (result?.sent) sent += 1;
  }
  // Merged, so a wake written during the pass stands.
  await cursorRef.set({ after: reached, wokenThroughMs, ...(walk && wrapped ? { restUntilMs: Date.now() + AUTO_SEND_WALK_REST_MS } : {}),
    updatedAtIso: new Date().toISOString() }, { merge: true });
  return { examined: ids.size, sent, wrapped };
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
  // The pass under way: a stop settles when it does (`gracefulShutdown.ts` waits), and only then hands back the lease.
  let current: Promise<void> = Promise.resolve();
  const tick = () => { current = run(); };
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
    if (!stopped) { timer = setTimeout(tick, options.intervalMs ?? 60_000); timer.unref?.(); }
  };
  timer = setTimeout(tick, 20_000); timer.unref?.();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    return running ? current.then(() => lease.stop()) : lease.stop();
  };
}
