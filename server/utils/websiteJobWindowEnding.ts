/**
 * The stored ending of a website job whose work window ran out.
 *
 * Only the window sweep writes it (`websiteJobWindowSweep`), on the job's own
 * record, beside the grant whose window passed. This module is the record and
 * its reading, and is pure, so the grant reader and the job pages can use it
 * without importing the sweep.
 *
 * The ending binds the job and the exact grant. A grant re-issued before
 * 2026-11-23 (expired-grant renewal, since removed) is a new window, so an ending
 * recorded for the old one stops speaking for the job; the job pages also show
 * it only while the window is still in the past (`websiteJobWorkWindow`), so an
 * owner-approved extension granted afterwards is honoured.
 */
import { z } from "zod";
import { crossRuntimeArtifactDigest, crossRuntimeDigest, matchesCrossRuntimeArtifactDigest } from "./crossRuntimeCanonical";
import { descriptionStatementShares } from "./jobSharedListing";
import { postedAsDescribedJob } from "./describedJob";
import { taskBriefUnclear } from "./siteTaskScope";

export const WEBSITE_JOB_WINDOW_ENDING_FIELD = "website_job_window_ending";
export const WEBSITE_JOB_WINDOW_ENDING_SCHEMA = "website_job_window_ending.v1";

/** What became of the ending's one email when the ending was recorded. */
export const WEBSITE_JOB_WINDOW_ENDING_NOTICES = [
  /** The email is in the outbox (this write queued it, or an earlier ending of the same job did). */
  "queued",
  /** The window ended before the cutover: recorded, never emailed. */
  "none_window_ended_before_cutover",
  /** No usable contact address is on file, so there is nobody to email. */
  "none_no_contact_on_file",
  /** The email for this exact window end was cancelled before it was sent; nothing more can be queued for it. */
  "none_cancelled_before_sending",
  /** Ending emails were retired (owner, 2026-11-19): the job page states the ending. */
  "none_emails_retired",
] as const;
export type WebsiteJobWindowEndingNotice = typeof WEBSITE_JOB_WINDOW_ENDING_NOTICES[number];

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/);
const sha = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const endingSchema = z.object({
  schema_version: z.literal(WEBSITE_JOB_WINDOW_ENDING_SCHEMA),
  request_id: id,
  /** The grant whose window ran out. */
  authority_digest: sha,
  /** When that window ended: the grant's expiry, or the end of its verified extension. */
  window_ended_at_epoch: z.number().finite().positive(),
  recorded_at_iso: z.string().datetime(),
  notice: z.enum(WEBSITE_JOB_WINDOW_ENDING_NOTICES),
  ending_digest: sha,
}).strict();
export type WebsiteJobWindowEnding = z.infer<typeof endingSchema>;

/** Seal a new ending. The digest covers every other field. */
export function sealWebsiteJobWindowEnding(value: Omit<WebsiteJobWindowEnding, "schema_version" | "ending_digest">): WebsiteJobWindowEnding {
  const payload = { schema_version: WEBSITE_JOB_WINDOW_ENDING_SCHEMA, ...value } as const;
  return endingSchema.parse({ ...payload, ending_digest: crossRuntimeArtifactDigest(payload, "ending_digest") });
}

/**
 * The ending recorded for the job's current grant, or null: none was recorded,
 * it does not read, or it was recorded for a grant that has since been re-issued.
 */
export function recordedWebsiteJobWindowEnding(record: Record<string, any> | undefined): WebsiteJobWindowEnding | null {
  const parsed = endingSchema.safeParse(record?.[WEBSITE_JOB_WINDOW_ENDING_FIELD]);
  const grant = record?.website_scene_sponsorship;
  if (!parsed.success || !matchesCrossRuntimeArtifactDigest(parsed.data, "ending_digest")
    || parsed.data.request_id !== grant?.request_id || parsed.data.authority_digest !== grant?.authority_digest) return null;
  return parsed.data;
}


/**
 * A job that never received a grant has no window of its own. The same sweep keeps a clock for it
 * on the job's record, started the first time the sweep sees the job waiting with no grant (so a job
 * already waiting when this shipped starts its clock then, never at its creation), and restarted when
 * the wait passes from the site to Blueprint. It runs for the length a grant's window would have
 * (`websiteJobWindowSeconds`), fixed when the clock starts.
 *
 * - `site`: we never received a finished recording, or the job is held for a step only the site can
 *   take (splitting a several-step task, or describing it in one sentence).
 * - `blueprint`: the site has done its part and Blueprint has not issued the grant: our fault or a
 *   money wait. The ops monitor pages before the job ends.
 */
export const WEBSITE_JOB_NO_GRANT_CLOCK_FIELD = "website_job_no_grant_clock";
export const WEBSITE_JOB_NO_GRANT_ENDING_FIELD = "website_job_no_grant_ending";
/** Top-level number so a single-field range query (automatic index) finds a wait due its page; null once paged. */
export const WEBSITE_JOB_NO_GRANT_PAGE_DUE_FIELD = "website_job_no_grant_page_due_at_ms";
export const WEBSITE_JOB_NO_GRANT_WAITS = ["site", "blueprint"] as const;
export type WebsiteJobNoGrantWait = typeof WEBSITE_JOB_NO_GRANT_WAITS[number];

const clockSchema = z.object({
  schema_version: z.literal("website_job_no_grant_clock.v1"),
  request_id: id,
  waiting_on: z.enum(WEBSITE_JOB_NO_GRANT_WAITS),
  since_epoch: z.number().int().positive(),
  window_seconds: z.number().int().positive(),
  /** The active capture the wait is about; absent on clocks started before it was recorded. */
  capture_id: id.optional(),
  /** When the ops monitor paged this wait; absent until it has. */
  paged_at_iso: z.string().datetime().optional(),
}).strict();
export type WebsiteJobNoGrantClock = z.infer<typeof clockSchema>;

/**
 * How long a job waits on the site (its first video, a smaller video, or its one sentence) before it ends: a week
 * (owner, 2026-11-20), whatever a grant's window is. A grant's window bounds what Blueprint spends on a job; it was
 * never meant to bound how long a site has to film, and at one day it ended jobs from sites that film on their next
 * shift. A clock started shorter than this (before the change) runs this long too; a wait on Blueprint keeps the
 * window it started with.
 */
export const WEBSITE_JOB_SITE_WAIT_SECONDS = 7 * 86400;
/** The window a new clock for this wait starts with. */
export const noGrantWaitWindowSeconds = (waitingOn: WebsiteJobNoGrantWait, grantWindowSeconds: number) =>
  waitingOn === "site" ? WEBSITE_JOB_SITE_WAIT_SECONDS : grantWindowSeconds;
/** When a clock ends: its own window, and never sooner than a week for a wait on the site. */
export const noGrantClockEndsAtEpoch = (clock: Pick<WebsiteJobNoGrantClock, "since_epoch" | "window_seconds" | "waiting_on">) =>
  clock.since_epoch + (clock.waiting_on === "site" ? Math.max(clock.window_seconds, WEBSITE_JOB_SITE_WAIT_SECONDS) : clock.window_seconds);

/** The job's no-grant clock, or null: none started, it does not read, or it names another job. */
export function websiteJobNoGrantClock(record: Record<string, any> | undefined, requestId: string): WebsiteJobNoGrantClock | null {
  const parsed = clockSchema.safeParse(record?.[WEBSITE_JOB_NO_GRANT_CLOCK_FIELD]);
  return parsed.success && parsed.data.request_id === requestId ? parsed.data : null;
}
export const newWebsiteJobNoGrantClock = (value: Omit<WebsiteJobNoGrantClock, "schema_version">): WebsiteJobNoGrantClock =>
  clockSchema.parse({ schema_version: "website_job_no_grant_clock.v1", ...value });

/** What became of a no-grant ending's one email when the ending was recorded. */
export const WEBSITE_JOB_NO_GRANT_ENDING_NOTICES = [
  "queued",
  "none_no_contact_on_file",
  /**
   * No backfill: when the sweep first saw the job, it had already waited at least one window since
   * its latest site activity, so it would have ended before this change. Recorded, never emailed or paged.
   */
  "none_waited_before_this_change",
  /** No backfill: the job's own stored times could not be read when the sweep first saw it, so it is taken as old. */
  "none_age_unknown",
  /** Ending emails were retired (owner, 2026-11-19): the job page states the ending. */
  "none_emails_retired",
] as const;
export type WebsiteJobNoGrantEndingNotice = typeof WEBSITE_JOB_NO_GRANT_ENDING_NOTICES[number];

/**
 * Why a no-grant job ended, when the ending names it. Absent on every other ending.
 * - `video_over_ingest_limit`: the site was asked for a smaller video (`WEBSITE_LARGE_VIDEO_ASK_FIELD`)
 *   and none arrived while the site's clock ran.
 */
export const WEBSITE_JOB_NO_GRANT_ENDING_REASONS = ["video_over_ingest_limit"] as const;
export type WebsiteJobNoGrantEndingReason = typeof WEBSITE_JOB_NO_GRANT_ENDING_REASONS[number];

const noGrantEndingSchema = z.object({
  schema_version: z.literal("website_job_no_grant_ending.v1"),
  request_id: id,
  waiting_on: z.enum(WEBSITE_JOB_NO_GRANT_WAITS),
  /** Optional and additive: an ending without it reads as before. */
  reason: z.enum(WEBSITE_JOB_NO_GRANT_ENDING_REASONS).optional(),
  waiting_since_epoch: z.number().int().positive(),
  ended_at_epoch: z.number().finite().positive(),
  recorded_at_iso: z.string().datetime(),
  notice: z.enum(WEBSITE_JOB_NO_GRANT_ENDING_NOTICES),
  ending_digest: sha,
}).strict();
export type WebsiteJobNoGrantEnding = z.infer<typeof noGrantEndingSchema>;

export function sealWebsiteJobNoGrantEnding(value: Omit<WebsiteJobNoGrantEnding, "schema_version" | "ending_digest">): WebsiteJobNoGrantEnding {
  const payload = { schema_version: "website_job_no_grant_ending.v1", ...value } as const;
  return noGrantEndingSchema.parse({ ...payload, ending_digest: crossRuntimeArtifactDigest(payload, "ending_digest") });
}

/**
 * A job that needs no video to go on, with a usable brief: a legacy job under description statement v5, or a job posted
 * by describing it (description authority v7, owner 2026-11-29; `describedJob.ts`), with or without a video added since.
 * Nothing ends it or reminds it for lacking a video: the no-grant clock keeps no wait on the site's video for it.
 */
export function descriptionOnlyJobComplete(record: Record<string, any> | undefined): boolean {
  return (descriptionStatementShares(record) || postedAsDescribedJob(record)) && !taskBriefUnclear(record?.site_task_scope);
}

/**
 * The no-grant ending recorded for this job, or null: none was recorded, it does not read, or the
 * job has a grant now. The job is named by `requestId`, or by the record's own `requestId` when it
 * carries one. A grant issued later (the owner's fix of the wait) is the job's own window,
 * which the window sweep ends; the no-grant ending then stops speaking for the job.
 *
 * An ending recorded for a complete description-only job (`descriptionOnlyJobComplete`) as a wait on the site does
 * not speak for it either. Keep the historical record and leave the draft available to its owner.
 */
export function recordedWebsiteJobNoGrantEnding(record: Record<string, any> | undefined,
  requestId: string | undefined = typeof record?.requestId === "string" ? record.requestId : undefined): WebsiteJobNoGrantEnding | null {
  if (!record || record.website_scene_sponsorship) return null;
  const parsed = noGrantEndingSchema.safeParse(record[WEBSITE_JOB_NO_GRANT_ENDING_FIELD]);
  if (!parsed.success || (requestId !== undefined && parsed.data.request_id !== requestId)
    || !matchesCrossRuntimeArtifactDigest(parsed.data, "ending_digest")) return null;
  if (parsed.data.waiting_on === "site" && !parsed.data.reason && descriptionOnlyJobComplete(record)) return null;
  // A described job is never ended for its video, whichever video wait was recorded (owner, 2026-11-29).
  if (parsed.data.waiting_on === "site" && postedAsDescribedJob(record) && !taskBriefUnclear(record?.site_task_scope)) return null;
  return parsed.data;
}


/**
 * The new-video ask for a job whose active capture's video was too large for frame extraction
 * (`websiteLargeVideoBlock.ts`). Only the no-grant sweep writes it, beside the marker it read, and
 * clears it once the marker no longer speaks for the job's active capture (a replacement became
 * active, or the marker went). The job page shows the ask while it names the active capture.
 */
export const WEBSITE_LARGE_VIDEO_ASK_FIELD = "website_large_video_ask";
const largeVideoAskSchema = z.object({
  schema_version: z.literal("website_large_video_ask.v1"),
  request_id: id,
  capture_id: id,
  raw_video_object: z.string().min(1).max(512),
  raw_video_size_bytes: z.number().int().positive(),
  /** Binds the ask to this capture and blocked video; it names the ask's one email. */
  ask_digest: sha,
  recorded_at_iso: z.string().datetime(),
}).strict();
export type WebsiteLargeVideoAsk = z.infer<typeof largeVideoAskSchema>;

export function newWebsiteLargeVideoAsk(value: Omit<WebsiteLargeVideoAsk, "schema_version" | "ask_digest">): WebsiteLargeVideoAsk {
  const ask_digest = crossRuntimeDigest({ capture_id: value.capture_id, raw_video_object: value.raw_video_object,
    raw_video_size_bytes: value.raw_video_size_bytes });
  return largeVideoAskSchema.parse({ schema_version: "website_large_video_ask.v1", ...value, ask_digest });
}
/** The recorded ask for this job's capture, or null: none, unreadable, or about another capture. */
export function websiteLargeVideoAsk(record: Record<string, any> | undefined, requestId: string,
  captureId: string): WebsiteLargeVideoAsk | null {
  const parsed = largeVideoAskSchema.safeParse(record?.[WEBSITE_LARGE_VIDEO_ASK_FIELD]);
  return parsed.success && parsed.data.request_id === requestId && parsed.data.capture_id === captureId ? parsed.data : null;
}
