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
  // A job companies can see has its video; any other says whether the video is still to come.
  if (!listed) {
    const walkthrough = await savedWalkthrough(siteWalkthroughIdentity(id, record)).catch(() => null);
    return walkthrough && !walkthrough.received ? { kind: "needs_video" } : { kind: "not_posted" };
  }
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

/** The poster's jobs, newest first; `thumbnailPath` is where the list page loads each job's picture. */
export async function listPosterJobs(posterKey: string, thumbnailPath: (jobId: string) => string): Promise<PosterJobRow[]> {
  if (!db) throw new Error("poster_jobs_store_unavailable");
  const snapshot = await db.collection("inboundRequests").where(POSTER_EMAIL_KEY_FIELD, "==", posterKey).limit(POSTER_JOBS_CAP).get();
  const owned = snapshot.docs.map(doc => ({ id: doc.id, record: doc.data() as Record<string, any> }))
    .filter(job => posterOwnsJob(job.record, posterKey))
    .sort((a, b) => createdMs(b.record) - createdMs(a.record) || a.id.localeCompare(b.id));
  return Promise.all(owned.map(async ({ id, record }): Promise<PosterJobRow> => {
    const { access, brief } = await loadCompanyJobAccess(id, record);
    const summary = typeof brief?.summary === "string" && brief.summary.trim() !== "Your site task" ? brief.summary.trim() : "";
    const [place, status] = await Promise.all([placeForSite(record), statusOf(id, record, access.listed)]);
    const thumbnail = taskThumbnailUrl(id, record) ? thumbnailPath(id) : null;
    return { id, sentence: summary, taskFamily: access.listed ? access.details.taskFamily : anonymizedOpportunityDraft(summary).taskFamily,
      place, thumbnailUrl: thumbnail, ...(thumbnail ? { thumbnailSource: thumbnailSourceOf(record) } : {}), status };
  }));
}
