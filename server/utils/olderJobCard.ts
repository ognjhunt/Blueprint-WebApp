/**
 * An older job listed as its anonymized job card (owner, 2026-12-02: un-hide the stranded older jobs).
 *
 * A job posted under a statement that did not say "we share your job with robot deployment companies we've approved"
 * (recording statements `2026-09-18.v1`, `2026-11-02.v2`, `2026-11-11.v3`, or a description statement before the sharing
 * ones) is closed to companies as `older_statement` (`teamJobAccess`). From first principles each such job is listed with
 * only what its own agreement covered:
 *
 * - `terms_card`: the Terms the site accepted with the job (its stored `terms_acceptance`) are a version whose words hold
 *   the card clause, read from the archived pages: 2026-11-02.1 (`TermsEarlier.tsx`: "Starting a job authorizes an
 *   anonymized job card for partners approved for the beta." / "Starting a job authorizes Fullshift to publish an
 *   anonymized job card so partners approved for the beta can discover the job. A job started without a card stays
 *   unlisted unless you publish one from its job page. Footage, reconstruction, exact location, contacts and sensitive
 *   operating details remain restricted." / "Partners see only the anonymized job card. You can hide it at any time.")
 *   and 2026-11-25.1 (`TermsAnnounced.tsx`, the same words, accepted between 2026-11-11 and 2026-11-12). No other
 *   archived Terms page holds the clause, and no version older than 2026-11-02.1 is archived here, so none other counts.
 *   AND the record shows the card was authorized and not hidden: the job's card record under the old card statement
 *   (`public_task_listing`, `public-task-card-v1`) is on (`enabled`, no `reviewRequired`), or, with none, the site pressed
 *   "Find a deployment company for this job", whose sentence shares "an anonymised summary of your job"
 *   (`introduction_request`, `jobCardAnswerConsent.ts`). A job started without a card has neither and stays unlisted, as
 *   those Terms say. A card turned off, a material change awaiting the site's review, a site-set pause (the old hide,
 *   `workspace_task.paused`) or a narrower retired-dossier audience (`legacyRestriction`, checked before this) hides it.
 * - `description_statement`: a job sent without a video under description statement v5 ("We share your job with robot
 *   deployment companies we've approved.") and no recording grant: its own words share the job, but name neither its
 *   answers nor its city and state, so it is listed as the same card.
 *
 * Listed as a card only: the name-screened job description (the same name check as any described job before a company
 * reads it), its kind and the country alone. No video, no simulation, no "Ask for a video" or "Ask for a simulation", no
 * answers to its quick questions (the Terms' "sensitive operating details"), no summary line, no brief title and no link
 * to the site's other jobs. A company may apply, ask a question and send its offer as on any job; the site's Accept still
 * needs its proof (`siteProof.ts`). Nothing is spent on a card but that name check, under the job's cap: no job brief,
 * summary line, company research or thumbnail is started for it.
 *
 * Older jobs lack the listing record every company surface reads (`job-shared-2026-11-12`): the sweep writes the minimum,
 * once per job (`sweepOlderJobCards`), keeping the old card record beside it (`older_job_card.card_before`).
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { backfillDuePage } from "./dueSweep";
import { logger } from "../logger";
import { DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION } from "../../client/src/lib/siteSubmissionAuthority";
import { isJobCardAnswerStatementVersion } from "../../client/src/lib/jobCardAnswerConsent";
import { buildJobSharedListing, descriptionStatementShares, isJobSharedListing, recordingStatementShares } from "./jobSharedListing";
import { describedJobShares, postedAsDescribedJob } from "./describedJob";
import { isInternalTestJob } from "./internalTestJob";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { listingConsentVersion } from "./taskListingDetails";

/** The Terms versions whose own words authorize the anonymized job card (see the header). */
export const TERMS_VERSIONS_WITH_JOB_CARD: readonly string[] = ["2026-11-02.1", "2026-11-25.1"];
/** On the job, once its card listing is written: `{ basis, listed_at_iso, card_before? }`. */
export const OLDER_JOB_CARD_FIELD = "older_job_card";

export type OlderJobCardBasis = "terms_card" | "description_statement";

type Data = Record<string, any>;
const isRecord = (value: unknown): value is Data => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The job's card record under the old card statement: on the job still, or kept beside the listing the sweep wrote. */
function oldCardOf(record: Data): Data | null {
  const current = record.public_task_listing;
  if (isRecord(current) && current.consentVersion === listingConsentVersion) return current;
  const kept = record[OLDER_JOB_CARD_FIELD]?.card_before;
  return isRecord(kept) && kept.consentVersion === listingConsentVersion ? kept : null;
}

/**
 * Why an older job may be listed as its card, or null. Null for anything shared by a sharing statement (it is listed by
 * its own rule), a job that is not a site's, an internal test job, a withdrawn one, or one whose card is not authorized
 * or is hidden.
 */
export function olderJobCardBasis(record: unknown): OlderJobCardBasis | null {
  if (!isRecord(record) || !isRecord(record.request)) return null;
  const raw = record;
  if (raw.request.buyerType !== "site_operator" || isInternalTestJob(raw)) return null;
  if (raw.capture_withdrawal || projectWebsiteCaptureRights(raw).consent_revoked) return null;
  if (recordingStatementShares(raw) || describedJobShares(raw)) return null;
  // The site's own pause from before sharing was the service hid its card; it still does here.
  if (raw.workspace_task?.paused === true) return null;
  if (descriptionStatementShares(raw) && !postedAsDescribedJob(raw)
    && raw.request.description_authority?.statement_version === DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION) return "description_statement";
  const terms = raw.terms_acceptance;
  if (!isRecord(terms) || terms.accepted_terms !== true || !TERMS_VERSIONS_WITH_JOB_CARD.includes(String(terms.terms_version))) return null;
  const card = oldCardOf(raw);
  if (card) return card.enabled === true && card.reviewRequired !== true ? "terms_card" : null;
  return isRecord(raw.introduction_request) && isJobCardAnswerStatementVersion(raw.introduction_request.statement_version)
    ? "terms_card" : null;
}

/**
 * The fields that list an older job as its card, written once, or null: not eligible, or its listing record is there.
 * The old card record is kept beside it, never rewritten; nothing else of the job changes.
 */
export function olderJobCardListingWrite(record: Data, atIso: string, taskStatement: string | null): Data | null {
  const basis = olderJobCardBasis(record);
  if (!basis || isJobSharedListing(record)) return null;
  const before = record.public_task_listing;
  return {
    public_task_listing: buildJobSharedListing({ taskStatement, atIso,
      ...(basis === "description_statement" ? { descriptionStatementVersion: DESCRIPTION_AUTHORITY_NO_VIDEO_V5_VERSION }
        : { olderJobCardTermsVersion: String(record.terms_acceptance.terms_version) }) }),
    [OLDER_JOB_CARD_FIELD]: { basis, listed_at_iso: atIso, ...(isRecord(before) ? { card_before: before } : {}) },
  };
}

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/**
 * Older jobs are a fixed set: every one was posted before this date (a few weeks after this bound went in, so none is
 * missed). A page opened before 2026-11-29 that still posts under v5 gets its card at posting, so later jobs need no
 * sweep.
 */
export const OLDER_JOBS_BEFORE = new Date("2027-01-15T00:00:00.000Z");
/** On a site job whose posting date the date query cannot see (none, or not a timestamp). */
const UNDATED_FIELD = "older_job_undated";
const PAGE = 100;

/**
 * The site jobs that may be older jobs, a page at a time, so a sweep never holds more than a page of records: those
 * posted before `OLDER_JOBS_BEFORE`, then those with no date it can compare. The second are marked by a paged scan of
 * every site job (`backfillDuePage`), which ends for good once a whole scan a day after the first has run.
 */
export async function* olderJobPages(nowMs: number): AsyncGenerator<FirebaseFirestore.QueryDocumentSnapshot[]> {
  if (!db) return;
  const jobs = db.collection("inboundRequests");
  await backfillDuePage({ name: "older_jobs_undated_backfill", query: jobs.where("request.buyerType", "==", "site_operator"),
    field: UNDATED_FIELD, pageSize: PAGE, pages: Number.MAX_SAFE_INTEGER, nowMs, visit: async doc => {
      const at = doc.data()?.createdAt;
      if (typeof at?.toDate !== "function" && !(at instanceof Date)) await doc.ref.update({ [UNDATED_FIELD]: true });
    } });
  for (const query of [jobs.where("createdAt", "<", OLDER_JOBS_BEFORE).orderBy("createdAt"),
    jobs.where(UNDATED_FIELD, "==", true).orderBy("__name__")]) {
    let after: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    for (;;) {
      const { docs } = await (after ? query.startAfter(after) : query).limit(PAGE).get();
      const siteJobs = docs.filter(doc => doc.data()?.request?.buyerType === "site_operator");
      if (siteJobs.length) yield siteJobs;
      if (docs.length < PAGE) break;
      after = docs[docs.length - 1];
    }
  }
}

/** The sweeps of older jobs run at most once a day (`opsSweeps/older_jobs`). */
export const OLDER_JOBS_SWEEP_DOC = "opsSweeps/older_jobs";
export const OLDER_JOBS_SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether the named older-jobs sweep is due (`everyMs` since it last ran, a day by default), and if so marks it run now
 * (one transaction, so two workers do not both run it). `field` names the sweep on the marker.
 */
export async function claimOlderJobsSweep(field: string, nowMs: number, everyMs = OLDER_JOBS_SWEEP_EVERY_MS): Promise<boolean> {
  if (!db) return false;
  const store = db;
  const [collection, id] = OLDER_JOBS_SWEEP_DOC.split("/");
  const ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const last = Date.parse(String((await tx.get(ref)).data()?.[field] ?? ""));
    if (Number.isFinite(last) && nowMs - last < everyMs) return false;
    tx.set(ref, { [field]: new Date(nowMs).toISOString() }, { merge: true });
    return true;
  });
}

/**
 * The one-time sweep, re-run daily for a page opened before 2026-11-29 that still posts under v5: every site job that may be
 * listed as its card and lacks its listing record gets it (`olderJobCardListingWrite`), read and written in one
 * transaction, then goes to the approved companies as any job does. Nothing is spent here. Returns how many were listed.
 */
export async function sweepOlderJobCards(nowMs = Date.now(), options: { force?: boolean } = {}): Promise<{ examined: number; listed: number }> {
  const summary = { examined: 0, listed: 0 };
  if (!db || isPullRequestPreview()) return summary;
  if (!options.force && !await claimOlderJobsSweep("cards_swept_at_iso", nowMs)) return summary;
  const store = db;
  const { teamJobAccess } = await import("./teamJobAccess");
  const listed: string[] = [];
  for await (const docs of olderJobPages(nowMs)) for (const doc of docs) {
    const data = doc.data();
    if (!olderJobCardBasis(data) || isJobSharedListing(data)) continue;
    summary.examined += 1;
    try {
      const briefRef = store.collection("siteTaskBriefs").doc(doc.id);
      const wrote = await store.runTransaction(async tx => {
        const [job, brief] = [await tx.get(doc.ref), await tx.get(briefRef)];
        const record = job.data();
        if (!record) return false;
        const summaryText = brief.data()?.summary;
        const write = olderJobCardListingWrite(record, new Date(nowMs).toISOString(), typeof summaryText === "string" ? summaryText : null);
        // Only a job the one listing rule then lists: a job held, closed, ended or kept private by its site gets no record.
        if (!write || !teamJobAccess({ ...record, ...write }).listed) return false;
        tx.update(doc.ref, write as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
        return true;
      });
      if (wrote) { summary.listed += 1; listed.push(doc.id); }
    } catch (error) {
      logger.warn({ error, requestId: doc.id }, "Could not list an older job as its card; the next sweep will");
    }
  }
  if (listed.length) {
    const { sendJobToCompaniesIfListed } = await import("./jobAutoSend");
    for (const id of listed) await sendJobToCompaniesIfListed(id);
  }
  return summary;
}
