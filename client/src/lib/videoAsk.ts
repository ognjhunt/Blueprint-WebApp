/**
 * The words of a described job's video (owner, 2026-11-29; spec 12): a site may add a video any time, and an approved
 * deployment company may press "Ask for a video". One list, read by the pages, the emails and their tests.
 */

/** The company's button, on a described job's page, where the video would be. */
export const ASK_FOR_VIDEO_LABEL = "Ask for a video";
export const NO_VIDEO_YET = "No video yet";
/** In the job summary a company downloads: a described job has no video, and none is being prepared. */
export const NO_VIDEO_YET_SUMMARY = "No video yet. You can ask the site for one on the job's page.";
/**
 * Under the company's panel before it asks. Only the first company's ask emails the site; a later one is counted on the
 * site's page ("2 companies asked to see it."), so the line says the site is told, not emailed (`server/utils/videoAsks.ts`).
 */
export const ASK_FOR_VIDEO_LINE = "We tell the site. You hear when it adds one.";
/** After the company asked. */
export const videoAskedLine = (askedAtIso: string) => `You asked on ${new Date(askedAtIso).toLocaleDateString("en-US",
  { month: "long", day: "numeric" })}.`;
export const VIDEO_ASK_FAILED = "Your ask could not be sent just now. Try again.";
export const VIDEO_ASK_NOT_SHARED = "This job is not open for that any more.";
/**
 * A press from a page opened before the site's video arrived (stress test lane D, finding D-10): the video is in, or being
 * prepared ("The video is being prepared.", `VIDEO_PREPARING`). The page then reads the job again.
 */
export const VIDEO_ASK_VIDEO_IN = "The site added a video.";
export const VIDEO_ASK_VIDEO_CODES = ["video_in", "video_preparing"] as const;

/** The site's "Add a video" card on its job page. */
export const ADD_VIDEO_TITLE = "Add a video";
export const ADD_VIDEO_LINE = "Show companies the job. About 30 seconds on your phone.";
export const companiesAskedLine = (count: number) => count === 1 ? "1 company asked to see it." : `${count} companies asked to see it.`;

/** The site's one email when a company first asks (never the company's name). */
export const VIDEO_ASK_EMAIL = {
  // The subject says what is asked for: a video (finding J-24, owner 2026-11-29).
  subject: "A company asked for a video of your job",
  line: "A deployment company asked to see a video of your job. About 30 seconds on your phone.",
  button: "Add a video",
} as const;

/** Each asking company's one email once the site's video is in. */
export const VIDEO_ADDED_EMAIL = {
  subject: "The site added a video",
  line: "The site added a video to a job you asked about.",
  button: "Open the job",
} as const;

/** Find jobs: the card's label, and the filter. */
export const HAS_VIDEO_LABEL = "Video";
export const HAS_VIDEO_FILTER = "Has a video";
/** "Ask for a simulation" is offered only once the job has a video. */
export const SIMULATION_NEEDS_VIDEO = "A simulation can be asked for once the site adds a video.";
