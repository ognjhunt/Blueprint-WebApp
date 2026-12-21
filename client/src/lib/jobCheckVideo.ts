/**
 * A video added to a job check on the home page (owner, 2026-12-20), shared by the browser and the server.
 *
 * The video is optional. The check runs on the words alone as before; a video is sent only after the press on "Check my
 * job", read once, and the check then runs again with what the video shows. It is not a job's video: it never reaches the
 * capture path, frame extraction or a deployment company (`server/utils/jobCheckVideo.ts`).
 */

/** The largest video the home box takes: 150 MB, about one to two minutes from a phone. */
export const JOB_CHECK_VIDEO_MAX_BYTES = 150_000_000;
/** The longest video read. What a reading costs follows the video's length, so this is the cost limit for one video. */
export const JOB_CHECK_VIDEO_MAX_SECONDS = 120;
export const JOB_CHECK_VIDEO_EXTENSIONS = ["mov", "mp4"] as const;
export type JobCheckVideoExtension = typeof JOB_CHECK_VIDEO_EXTENSIONS[number];
/** What the file picker offers: the two kinds a phone records. */
export const JOB_CHECK_VIDEO_ACCEPT = ".mov,.mp4,video/mp4,video/quicktime";

/**
 * The one line shown from the moment a video is chosen, recorded with the video under this version. Owner, 2026-12-21
 * ("cut it to the minimum"): the shortest words that still say whose call it is to film, and who will not see it. New
 * words need a new version and the owner's approval (`client/tests/recordedStatements.guard.test.ts`).
 */
export const JOB_CHECK_VIDEO_STATEMENT_VERSION = "job-check-video-2026-12-21.v1";
export const JOB_CHECK_VIDEO_STATEMENT = "Only add video you're allowed to film and share. Companies won't see it.";
/**
 * The line it replaced, shown on 2026-12-20 and 21. It says all the shorter one does and more (the sound is still
 * removed), so a video sent under it from a page still open is taken, and the version pressed is what is recorded.
 */
export const JOB_CHECK_VIDEO_STATEMENT_2026_12_20_VERSION = "job-check-video-2026-12-20.v1";
export const JOB_CHECK_VIDEO_STATEMENT_2026_12_20 =
  "By adding a video, you confirm you're allowed to film and share this work area. Companies won't see it, and we remove the sound.";
/** Every version an upload may arrive under, the current one first. */
export const JOB_CHECK_VIDEO_STATEMENT_VERSIONS = [JOB_CHECK_VIDEO_STATEMENT_VERSION, JOB_CHECK_VIDEO_STATEMENT_2026_12_20_VERSION] as const;

export const ADD_VIDEO = "Add video";
export const REMOVE_VIDEO = "Remove video";
/** Beside a video the answer on the page did not have: one press checks the same words with it. */
export const CHECK_WITH_VIDEO = "Check with my video";
export const CHECKING_WITH_VIDEO = "Checking your job…";
export const CHECK_WITH_VIDEO_FAILED = "We couldn’t finish the check.";
export const VIDEO_TOO_LARGE = "Use a video under 150 MB.";
export const VIDEO_TOO_LONG = "Use a video under 2 minutes.";
export const VIDEO_WRONG_TYPE = "Use an MP4 or MOV video.";

/** The kind of video a file's name says it is, or null for anything the box does not take. */
export function jobCheckVideoExtension(name: string): JobCheckVideoExtension | null {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim());
  const extension = match?.[1].toLowerCase();
  return JOB_CHECK_VIDEO_EXTENSIONS.find(known => known === extension) ?? null;
}

/** What to do about a file the box cannot take, or null. Length is checked apart: it needs the file opened. */
export function jobCheckVideoProblem(file: { name: string; size: number }): string | null {
  if (!jobCheckVideoExtension(file.name) || file.size <= 0) return VIDEO_WRONG_TYPE;
  return file.size > JOB_CHECK_VIDEO_MAX_BYTES ? VIDEO_TOO_LARGE : null;
}

/** Why a video did not make it into a check. */
export type JobCheckVideoProblem = "too_large" | "too_long" | "not_video" | "limit" | "unavailable" | "failed" | "unread";
/** Where a sent video stands, as the page that sent it shows it. */
export type JobCheckVideoProgress =
  /** Chosen on the home page, and no check has run to send it with. */
  | { phase: "waiting" }
  /** The page was reloaded before it was sent: a file is held in the page only. */
  | { phase: "lost" }
  | { phase: "uploading"; percent: number }
  | { phase: "reading" }
  /** `included`: the result on the page came from a check that had the video. */
  | { phase: "read"; included: boolean }
  | { phase: "unread"; problem: JobCheckVideoProblem }
  /** The person took the video back. */
  | { phase: "removed" };

const VIDEO_PROBLEMS: Readonly<Record<JobCheckVideoProblem, string>> = {
  too_large: VIDEO_TOO_LARGE, too_long: VIDEO_TOO_LONG, not_video: VIDEO_WRONG_TYPE,
  limit: "We can’t take more videos today.", unavailable: "We can’t read videos right now.",
  failed: "We couldn’t upload your video.", unread: "We couldn’t read your video.",
};
/** Said after any video that did not make it: the answer on the page stands, and it came from the words. */
export const WORDS_ONLY_RESULT = "This result uses your description only.";

/** The one line under the result that says where the video stands. A video never holds the answer back. */
export function jobCheckVideoLine(video: JobCheckVideoProgress): string {
  switch (video.phase) {
    case "waiting": return "Your video is not sent yet. It goes with your next check.";
    case "lost": return "Your video was not kept. To use it, add it on the home page again.";
    case "uploading": return `Uploading your video… ${video.percent}%`;
    case "reading": return "Reading your video. This result will update when it is done.";
    case "read": return video.included ? "This result includes your video." : "Your video was read. Your next check will include it.";
    case "unread": return `${VIDEO_PROBLEMS[video.problem]} ${WORDS_ONLY_RESULT}`;
    case "removed": return "Video removed. Your next check won’t use it.";
  }
}

/** Where a video stands once sent, as the server reports it. */
export const JOB_CHECK_VIDEO_STATES = ["reading", "read", "unread"] as const;
export type JobCheckVideoState = typeof JOB_CHECK_VIDEO_STATES[number];
