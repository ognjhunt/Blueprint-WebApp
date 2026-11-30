/**
 * How long a site's job description may be: one limit for the start form, the description editor, the "name the job"
 * form and every route that stores the description (stress test, 2026-11-24: the start form took 2,000 characters while
 * the editor and its routes took 300, so a site could not correct its own longer description). A box over the limit
 * says so in a plain sentence; nothing is cut off silently.
 *
 * 5,000 characters since the owner's direction of 2026-11-30: "the site should be able to be as descriptive as possible
 * ... the more details, the better" (it was 2,000).
 *
 * Everything that reads the description downstream takes this length, whole: the hold (`describedJobSentenceHold`) and
 * the name check (`freeTextScreening.ts`) read every character before anyone else does; the company's job page, its Find
 * jobs card and the PDF (`siteSentenceForCompany`), the summary line, the job brief and the follow-up picker read it up to
 * this limit; the internal test jobs route takes the same; the Pipeline's task context (`description`, any non-empty
 * text) carries it; and the film-link email names it on one line, shortened with an ellipsis for display only
 * (`filmLinkHandoff.ts`). Money: every model lane that reads it holds a call at the adapters' input ceiling (100,000
 * tokens by default), which 5,000 characters stay far below, so what a pass is held at is unchanged ($0.0129 at most for
 * the name check on its default model); a longer text is settled a little higher per pass, at most about $0.0003 more
 * for 3,000 more characters at that model's $0.10 per million input tokens.
 */
export const JOB_DESCRIPTION_MAX_LENGTH = 5000;

/** Said under a description box, and by the routes, when the text is longer than the limit. */
export const jobDescriptionTooLong = (length: number) =>
  `Your description is ${length.toLocaleString("en-US")} characters. Shorten it to ${JOB_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters or fewer.`;
/**
 * Under the description box once the text nears the limit (owner, 2026-11-30: "a character counter only once the text
 * nears the limit"): from 90% of it up to the limit, counted as the routes count it (trimmed). None below, and none
 * over it, where the limit's own line says the length instead.
 */
export const JOB_DESCRIPTION_COUNT_FROM = Math.floor(JOB_DESCRIPTION_MAX_LENGTH * 0.9);
export const jobDescriptionCount = (length: number): string | null => length >= JOB_DESCRIPTION_COUNT_FROM && length <= JOB_DESCRIPTION_MAX_LENGTH
  ? `${length.toLocaleString("en-US")} of ${JOB_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters` : null;
/** The routes' sentence, when they do not know the length the site sees. */
export const JOB_DESCRIPTION_TOO_LONG = `Shorten the description to ${JOB_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters or fewer.`;

/**
 * Whether a description says anything at all: it holds a letter, in any script (A-13, stress test 2026-11-29: "...!!!???"
 * and "🧹🧽✨" were posted and, once proven, listed to every approved company). One with no letter is treated as an empty
 * one, by the start form ("Say what the robot should do.") and by both routes that post a job.
 */
export const jobDescriptionHasWords = (text: string | null | undefined): boolean => /\p{L}/u.test(String(text ?? ""));
/** A description as the posting routes keep it: trimmed, or "" when it has no letter (`jobDescriptionHasWords`). */
export function jobDescriptionWords(text: unknown): string {
  const trimmed = typeof text === "string" ? text.trim() : "";
  return jobDescriptionHasWords(trimmed) ? trimmed : "";
}
