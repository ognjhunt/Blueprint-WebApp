/**
 * "Your jobs" for a site without an account (owner, 2026-11-28): every job the poster started and has not withdrawn, as
 * an employer's job list shows them: the picture, the site's own sentence, the city and state, one status and "Open".
 *
 * The list is keyed by the poster's email key (`posterEmailKey`), which reaches here only inside a sealed list link we
 * emailed to that address (`posterJobsToken.ts`); one job's own link never opens it. Every row is read again on each
 * request. It holds the site's own words and place only, never a company's name or contact details, and nothing of
 * another poster: a job is listed only when its stored email key is exactly the link's.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { anonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import type { PosterJobRow, PosterJobStatus } from "../../client/src/lib/siteJobs";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { POSTER_EMAIL_KEY_FIELD } from "./sitePoster";
import { loadCompanyJobAccess, taskThumbnailUrl, thumbnailSourceOf } from "./teamJobAccess";
import { savedWalkthrough, siteWalkthroughIdentity } from "./siteWalkthrough";
import { logger } from "../logger";

/** The most jobs one list reads. */
export const POSTER_JOBS_CAP = 100;
/** How the poster's records are read: every one, a page at a time, to a ceiling far above any real poster. */
let POSTER_JOBS_PAGE = 200;
const POSTER_JOBS_MAX_PAGES = 25;
export function setPosterJobsPageSizeForTests(size: number): void { POSTER_JOBS_PAGE = Math.max(1, Math.floor(size)); }

/** A job of this poster that the list may show: the same email key, a site's job, not withdrawn, not an internal test. */
export function posterOwnsJob(record: Record<string, any> | null | undefined, posterKey: string): record is Record<string, any> {
  return Boolean(record) && record![POSTER_EMAIL_KEY_FIELD] === posterKey && record!.request?.buyerType === "site_operator"
    && !isInternalTestJob(record) && !record!.debug?.autoCreatedByPipeline
    && !projectWebsiteCaptureRights(record!).consent_revoked && !record!.capture_withdrawal;
}

/** The job's own place for its own site: "City, State", the state, or the country; never the street address. */
async function placeForSite(record: Record<string, any>): Promise<string | null> {
  const metadata = record.request?.siteLocationMetadata;
  const read = async (value: unknown) => {
    if (!value) return "";
    try {
      const text = String(await decryptFieldValue(value as never) ?? "").trim();
      return text.length <= 60 && !/\d/.test(text) ? text : "";
    } catch { return ""; }
  };
  const [city, state] = await Promise.all([read(metadata?.city), read(metadata?.state)]);
  if (state) return city ? `${city}, ${state}` : state;
  const { countryOf } = await import("./companyJobPage");
  return countryOf(record).catch(() => null);
}

async function statusOf(id: string, record: Record<string, any>, listed: boolean): Promise<PosterJobStatus> {
  // A job companies cannot see is not posted yet; a video is optional (owner, 2026-11-29), so no job "needs a video".
  if (!listed) return { kind: "not_posted" };
  try {
    const { loadSiteCompanyActivity } = await import("./jobCompanies");
    const activity = await loadSiteCompanyActivity(id);
    const introductions = activity.introductions?.used ?? 0;
    if (introductions > 0) return { kind: "introductions", count: introductions };
    const responses = activity.entries.filter(entry => entry.kind === "answered").length;
    if (responses > 0) return { kind: "responses", count: responses };
  } catch (error) {
    logger.warn({ error, requestId: id }, "Could not read a listed job's responses for its site's list");
  }
  return { kind: "posted" };
}

const createdMs = (record: Record<string, any>) => {
  const created = record.createdAt;
  const ms = typeof created?.toMillis === "function" ? created.toMillis() : Date.parse(String(created ?? record.public_task_listing?.approvedAtIso ?? ""));
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * The jobs this poster still owns, newest first, read a page at a time before anything is left out or put in order: a
 * limit taken first would let withdrawn or older records crowd out the newest job. The "Your jobs" page and "Email me links to my jobs" both read through here.
 */
export async function posterOwnedJobs(posterKey: string): Promise<Array<{ id: string; record: Record<string, any> }>> {
  if (!db) throw new Error("poster_jobs_store_unavailable");
  const docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const matching = db.collection("inboundRequests").where(POSTER_EMAIL_KEY_FIELD, "==", posterKey).orderBy("__name__");
  for (let page = 0; page < POSTER_JOBS_MAX_PAGES; page += 1) {
    const last = docs[docs.length - 1];
    const snapshot = await (last ? matching.startAfter(last.id) : matching).limit(POSTER_JOBS_PAGE).get();
    docs.push(...snapshot.docs);
    if (snapshot.docs.length < POSTER_JOBS_PAGE) break;
  }
  return docs.map(doc => ({ id: doc.id, record: doc.data() as Record<string, any> }))
    .filter(job => posterOwnsJob(job.record, posterKey))
    .sort((a, b) => createdMs(b.record) - createdMs(a.record) || a.id.localeCompare(b.id));
}

/** The poster's jobs, newest first; `thumbnailPath` is where the list page loads each job's picture. */
export async function listPosterJobs(posterKey: string, thumbnailPath: (jobId: string) => string): Promise<PosterJobRow[]> {
  const owned = (await posterOwnedJobs(posterKey))
    // The page shows the newest; a poster with more than this is far past anything seen (the read above is the guard).
    .slice(0, POSTER_JOBS_CAP);
  return Promise.all(owned.map(async ({ id, record }): Promise<PosterJobRow> => {
    const { access, brief } = await loadCompanyJobAccess(id, record);
    const summary = typeof brief?.summary === "string" && brief.summary.trim() !== "Your site task" ? brief.summary.trim() : "";
    const [place, status] = await Promise.all([placeForSite(record), statusOf(id, record, access.listed)]);
    const address = taskThumbnailUrl(id, record);
    const thumbnail = address ? `${thumbnailPath(id)}?${address.split("?")[1]}` : null;
    // The drawing the job's current brief chose for its picture, as companies' cards show it (`jobDrawings.ts`).
    const drawing = await import("./jobBrief").then(({ jobDrawingOfRecord }) => jobDrawingOfRecord(record, brief));
    return { id, sentence: summary, taskFamily: access.listed ? access.details.taskFamily : anonymizedOpportunityDraft(summary).taskFamily,
      place, thumbnailUrl: thumbnail, ...(thumbnail ? { thumbnailSource: thumbnailSourceOf(record) } : {}), ...(drawing ? { drawing } : {}),
      status };
  }));
}
