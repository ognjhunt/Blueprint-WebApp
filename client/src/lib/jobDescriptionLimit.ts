/** One limit from homepage to posting, including the draft, private request
 * and review. Keep the input intact when displaying an over-limit error. */
export const JOB_DESCRIPTION_MAX_LENGTH = 10_000;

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
