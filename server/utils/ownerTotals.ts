/**
 * The owner's totals on the staff job page (`/admin/jobs`), one line, and the billable events as CSV (finding O-06).
 * Read only. Site jobs only: an internal test job and a company's workspace evaluation are not counted.
 *
 * Where a number is a plain count, it is a Firestore count query (introductions made). The billable events are read with
 * their status and made time only: one counts only once its introduction is made; one recorded but not made is counted
 * apart (owner, 2026-11-23). The per-job
 * numbers (with a video, shown to companies, with an answer) and the outcome answers need to know which job a record
 * belongs to, so they read the records with only the fields they need. Each number is best effort: one that cannot be
 * read is null, never the line.
 *
 * The CSV carries ids and times only: no site name, address or contact, and no price.
 *
 * A test introduction (Fullshift's internal test company on an internal test job, owner 2026-11-25) is never counted:
 * its event is a test event (`isTestBillableEvent`), outside every billable number and the CSV, and its sent company
 * email is taken out of the introductions made (as the test events made, read with the billable events).
 */
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { listAllBillableEvents, tallyBillableEvents } from "./billableEvents";
import { CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { COMPANY_RESPONSES_COLLECTION, COMPANY_SENDS_COLLECTION, INTRODUCTIONS_COLLECTION } from "./jobCompanies";
import { AUTO_SEND_FANOUT_FIELD, AUTO_SEND_FIELD } from "./jobAutoSend";
import { INTRODUCTION_COMPANY_KIND } from "./jobIntroductionGate";
import { INTERNAL_TEST_FIELD, isInternalTestJob } from "./internalTestJob";
import { isApprovedNotYetIn } from "./goalCounts";
import { companyMaySeeJobs } from "./companyTerms";
import { hasInternalTestCompanyMarker } from "./internalTestCompany";
import { UPDATE_VERSION, isWaitlistVersion } from "../../client/src/lib/taskUpdates";
import { siteWalkthroughIdentity } from "./siteWalkthrough";
import { iso } from "./workspace-projection";
import type { AdminJobTotals, AdminJobTotalsTally } from "../../client/src/types/jobConsole";

type Data = Record<string, any>;
type Store = FirebaseFirestore.Firestore;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const JOBS = "inboundRequests";
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/**
 * What the site collects before a job is posted (owner, 2026-12-20): job checks (`jobCheckArchive.ts`), requests to be told
 * (`taskUpdates.ts`) and company applications (`robotTeamEarlyAccess.ts`). Read here by count, state and time only: nothing
 * sealed is opened, and a job check is an attempt, not a site (`docs/legal/private-task-updates.md`).
 */
const JOB_CHECKS = "privateJobChecks";
const UPDATE_REQUESTS = "privateTaskUpdates";
const COMPANIES = "robotTeamAccess";

/** The job id a subcollection record belongs to, when it sits under `inboundRequests/{id}`. */
function jobIdOf(doc: FirebaseFirestore.QueryDocumentSnapshot): string | null {
  const job = doc.ref.parent.parent;
  return job && job.parent.id === JOBS ? job.id : null;
}

async function best<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch { return null; }
}

function hasVideo(session: Data | undefined): boolean {
  return Boolean(session?.browser_stored_upload?.completed_at_iso || session?.browser_pending_delivery?.completed_at_iso
    || session?.site_capture_bundle?.recorded_at_iso);
}

/**
 * Job checks by one of their fixed summary values, most first (then most in the last 7 days, then by name). A check with
 * no value read, such as one that failed, is counted under null: it is never dropped.
 */
function tally(checks: Data[], field: "kind" | "state" | "goal", inLastWeek: (at: number) => boolean): AdminJobTotalsTally[] {
  const groups = new Map<string | null, AdminJobTotalsTally>();
  for (const check of checks) {
    const key = typeof check[field] === "string" && check[field] ? check[field] as string : null;
    const group = groups.get(key) ?? { key, count: 0, week: 0 };
    group.count += 1;
    if (inLastWeek(check.startedAt)) group.week += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(a.key === null) - Number(b.key === null) || b.count - a.count || b.week - a.week
    || String(a.key).localeCompare(String(b.key)));
}

/** Jobs whose rows are read at once, among those with no send marker. */
const ROW_READ_CONCURRENCY = 20;

/**
 * How many of the jobs were shown to at least one company. The job's own record says so for the automatic send
 * (`company_auto_send`, or how far a send under way has got), so no row is read for it; a job with no marker (not sent,
 * sent by hand, or sent before the marker) has its own rows read.
 */
async function jobsShownToCompanies(jobs: FirebaseFirestore.QueryDocumentSnapshot[]): Promise<number> {
  const unmarked = jobs.filter(doc => !(doc.data()[AUTO_SEND_FIELD]?.count > 0 || doc.data()[AUTO_SEND_FANOUT_FIELD]?.count > 0));
  let shown = jobs.length - unmarked.length;
  for (let at = 0; at < unmarked.length; at += ROW_READ_CONCURRENCY) {
    const rows = await Promise.all(unmarked.slice(at, at + ROW_READ_CONCURRENCY)
      .map(doc => doc.ref.collection(COMPANY_SENDS_COLLECTION).select("voidedAtIso").get()));
    shown += rows.filter(found => found.docs.some(row => !row.data().voidedAtIso)).length;
  }
  return shown;
}

export async function loadJobTotals(now: Date = new Date(), store: Store | null = dbAdmin): Promise<AdminJobTotals> {
  if (!store) throw new Error("job_totals_store_unavailable");
  const db = store;
  const jobDocs = await db.collection(JOBS).where("request.buyerType", "==", "site_operator")
    .select("createdAt", INTERNAL_TEST_FIELD, "workspace_evaluation", "active_capture_id", AUTO_SEND_FIELD, AUTO_SEND_FANOUT_FIELD).get();
  const jobs = jobDocs.docs.filter(doc => { const record = doc.data(); return !record.workspace_evaluation && !isInternalTestJob(record); });
  const ids = new Set(jobs.map(doc => doc.id));
  const weekStart = now.getTime() - WEEK_MS;
  const thisWeek = jobs.filter(doc => { const at = Date.parse(iso(doc.data().createdAt) ?? ""); return at >= weekStart && at <= now.getTime(); }).length;
  const jobsWith = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => new Set(docs.map(jobIdOf).filter((id): id is string => Boolean(id && ids.has(id)))).size;

  const yearStart = now.getTime() - YEAR_MS;
  const inLastWeek = (at: number) => at >= weekStart && at <= now.getTime();
  const [withVideo, shownToCompanies, answered, introductions, introductionsMade, billable, checks, requests, waitlist, companies] = await Promise.all([
    best(async () => {
      if (!jobs.length) return 0;
      const refs = jobs.map(doc => db.collection("captureUploadSessions").doc(siteWalkthroughIdentity(doc.id, doc.data()).captureId));
      const sessions = await db.getAll(...refs, { fieldMask: ["browser_stored_upload", "browser_pending_delivery", "site_capture_bundle"] });
      return sessions.filter(session => hasVideo(session.data())).length;
    }),
    best(() => jobsShownToCompanies(jobs)),
    best(async () => jobsWith((await db.collectionGroup(COMPANY_RESPONSES_COLLECTION).select().get()).docs)),
    best(async () => (await db.collectionGroup(INTRODUCTIONS_COLLECTION).select("outcomes").get()).docs
      .filter(doc => { const id = jobIdOf(doc); return Boolean(id && ids.has(id)); })),
    best(async () => (await db.collection(CAPTURE_OUTBOX_COLLECTION).where("kind", "==", INTRODUCTION_COMPANY_KIND)
      .where("status", "==", "sent").count().get()).data().count),
    best(() => tallyBillableEvents(db)),
    // Job checks kept: the start time, the three fixed summary values of each (kind of job, state, goal) and whether it came
    // through an outreach link (`jobEmailLinks.ts`: the mark only, the link is never resolved here). Never its words.
    best(async () => (await db.collection(JOB_CHECKS).where("startedAt", ">", yearStart).select("startedAt", "kind", "state", "goal", "viaEmail", "internalTest", "source").get())
      .docs.map(doc => doc.data()).filter(row => !row.internalTest && row.source !== "video")),
    // Requests to be told: verified, under the current notice, within their year. Omit staff-marked tests and count new requests by first verification.
    best(async () => (await db.collection(UPDATE_REQUESTS).where("status", "==", "verified").select("version", "verifiedAt", "firstVerifiedAt", "qualification.reason", "internalTest").get()).docs
      .map(doc => doc.data()).filter(row => !row.internalTest && row.version === UPDATE_VERSION && row.verifiedAt > yearStart && row.qualification?.reason !== "test")),
    best(async () => (await db.collection(UPDATE_REQUESTS).where("status", "==", "waitlisted")
      .select("version", "waitlistedAt", "qualification.reason", "internalTest").get()).docs
      .map(doc => doc.data()).filter(row => !row.internalTest && isWaitlistVersion(row.version) && row.waitlistedAt > yearStart
        && row.waitlistedAt <= now.getTime() && row.qualification?.reason !== "test")),
    // Every company record, read once and counted in code: who applied, who waits, who can see jobs, and who is approved
    // but cannot see jobs yet (owner's goal, 2026-12-06).
    best(async () => (await db.collection(COMPANIES).get()).docs.map(doc => doc.data())),
  ]);
  const applied = companies
    ? companies.filter(record => record.partnerRole !== "technology" && record.source !== "invite" && !hasInternalTestCompanyMarker(record)) : null;
  // The company emails sent, less the test introductions' (read with the billable events): null when either is unread.
  const realIntroductionsMade = introductionsMade === null ? null : billable ? Math.max(0, introductionsMade - billable.testMade) : null;
  return {
    siteJobs: jobs.length,
    siteJobsThisWeek: thisWeek,
    withVideo,
    shownToCompanies,
    answered,
    introductionsAsked: introductions ? introductions.length : null,
    introductionsMade: realIntroductionsMade,
    outcomeAnswers: introductions
      ? introductions.reduce((sum, doc) => sum + (Array.isArray(doc.data().outcomes) ? doc.data().outcomes.length : 0), 0) : null,
    billableEvents: billable ? billable.made : null,
    billableEventsNotMade: billable ? billable.notMade : null,
    approvedNotYetIn: companies ? companies.filter(record => isApprovedNotYetIn(record)).length : null,
    jobChecks: checks ? checks.length : null,
    jobChecksThisWeek: checks ? checks.filter(row => inLastWeek(row.startedAt)).length : null,
    jobChecksViaEmail: checks ? checks.filter(row => row.viaEmail === true).length : null,
    jobChecksViaEmailThisWeek: checks ? checks.filter(row => row.viaEmail === true && inLastWeek(row.startedAt)).length : null,
    jobCheckKinds: checks ? tally(checks, "kind", inLastWeek) : null,
    jobCheckStates: checks ? tally(checks, "state", inLastWeek) : null,
    jobCheckGoals: checks ? tally(checks, "goal", inLastWeek) : null,
    updateRequests: requests ? requests.length : null,
    updateRequestsThisWeek: requests ? requests.filter(row => inLastWeek(row.firstVerifiedAt ?? row.verifiedAt)).length : null,
    waitlistJoins: waitlist ? waitlist.length : null,
    waitlistJoinsThisWeek: waitlist ? waitlist.filter(row => inLastWeek(row.waitlistedAt)).length : null,
    companyApplications: applied ? applied.length : null,
    companyApplicationsThisWeek: applied ? applied.filter(record => inLastWeek(Date.parse(record.appliedAtIso ?? ""))).length : null,
    companiesWaiting: applied ? applied.filter(record => record.status === "applied").length : null,
    companiesThatMaySeeJobs: companies ? companies.filter(record => companyMaySeeJobs(record)).length : null,
  };
}

/** One CSV cell: quoted, and a leading formula character neutralised so a spreadsheet does not run it. */
function cell(value: unknown): string {
  let out = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(out)) out = `'${out}`;
  return `"${out.replace(/"/g, '""')}"`;
}

export const BILLABLE_EVENTS_CSV_HEADER = ["event_id", "job_id", "company_id", "recorded_at", "made_at", "status"];

/** Every billable event, oldest first: ids, times and status only. One recorded but not made has an empty made_at. */
export async function billableEventsCsv(store: Store | null = dbAdmin): Promise<string> {
  const rows = (await listAllBillableEvents(store))
    .sort((a, b) => String(a.atIso ?? "").localeCompare(String(b.atIso ?? "")));
  return [BILLABLE_EVENTS_CSV_HEADER, ...rows.map(row => [row.id, row.requestId, row.companyId, row.atIso, row.madeAtIso, row.status])]
    .map(line => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
