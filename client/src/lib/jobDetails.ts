/**
 * The four optional details under the description box (owner, 2026-12-07). The box holds only the site's own words; what
 * the robot handles, where it picks up and puts down, how often and for how long, and anything unusual are labelled
 * fields of the form, so a label is never text the site seems to have written. They are still one description to the
 * server: the words, then, for each field that is filled, a blank line and "Label: answer", in this order, empty fields
 * left out. The 5,000-character limit counts the combined text. Pages read the labelled form back with
 * `jobDescriptionParts` (`jobDescriptionParts.ts`), which shows the words and the labelled answers apart.
 */
import { JOB_DETAIL_KEYS, type JobDetailKey } from "./jobExamples";
import { jobDetailLabels } from "./jobDetailKinds";
import type { OfferJobType } from "./pilotOffers";

export type JobDetails = Partial<Record<JobDetailKey, string>>;

/** Each field's key and visible label for a kind of job (the generic four for none): the label is also what the composed
 *  description carries. The answers keep their places when the kind, and so the labels, change. */
export const jobDetailFields = (kind?: OfferJobType | null): ReadonlyArray<{ key: JobDetailKey; label: string }> =>
  JOB_DETAIL_KEYS.map((key, index) => ({ key, label: jobDetailLabels(kind)[index] }));
export const JOB_DETAIL_FIELDS = jobDetailFields(null);
/** The closed section that holds them on the posting form, with the dates (first-yes design, 3 and 11). */
export const JOB_DETAILS_TITLE = "Add more about the job";
export const JOB_DETAILS_LINE = "Optional. Each answer helps a company decide.";
/** The most one detail may hold (a draft is kept within it). */
export const JOB_DETAIL_MAX_LENGTH = 1000;

/** The details as the draft keeps them: strings only, each within its bound; null when it holds nothing usable. */
export function cleanJobDetails(value: unknown): JobDetails | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const clean: JobDetails = {};
  for (const key of JOB_DETAIL_KEYS) {
    const text = (value as Record<string, unknown>)[key];
    if (typeof text === "string" && text.trim()) clean[key] = text.slice(0, JOB_DETAIL_MAX_LENGTH);
  }
  return Object.keys(clean).length ? clean : null;
}

/** Whether the draft's details hold a character of text. */
export const hasJobDetails = (details: JobDetails | null | undefined): boolean =>
  Boolean(details) && JOB_DETAIL_KEYS.some(key => (details![key] ?? "").trim() !== "");

/** Ends a sentence: `.`, `!`, `?` or `:`, possibly followed by a closing quote or bracket. */
const ENDS_A_SENTENCE = /[.!?:]["'”’)\]]*$/;
/** Whether the text (trimmed) already ends a sentence. */
export const endsSentence = (text: string): boolean => ENDS_A_SENTENCE.test(text.trim());
const closed = (text: string) => ENDS_A_SENTENCE.test(text) ? text : `${text}.`;

/**
 * The description as sent: the box's words, then each filled detail as a paragraph "Label: answer". With any detail
 * filled, each part ends in a full stop (the box's words and each answer): the name check's rule-based fallback
 * (`BLUEPRINT_DESCRIBED_JOB_NAME_CHECK=off`, `describedJobWordsForCompany`) takes a capitalised word that does not follow
 * a full stop for a name, and would take out "Where", "How" and "Anything" of the labels. A lone description is sent as typed.
 */
export function composeJobDescription(words: string, details: JobDetails | null | undefined, kind?: OfferJobType | null): string {
  const lead = words.trim();
  const answers = jobDetailFields(kind).flatMap(field => {
    const answer = (details?.[field.key] ?? "").trim();
    return answer ? [`${field.label}: ${closed(answer)}`] : [];
  });
  if (!answers.length) return lead;
  return [...(lead ? [closed(lead)] : []), ...answers].join("\n\n");
}

/**
 * The length of the composed description (what the limit counts), from the box's trimmed length, whether the box's
 * words already end a sentence (`endsSentence`) and the details.
 */
export function composedLength(boxLength: number, boxEndsSentence: boolean, details: JobDetails | null | undefined, kind?: OfferJobType | null): number {
  const answers = composeJobDescription("", details, kind);
  if (!answers) return boxLength;
  return boxLength + (boxLength ? (boxEndsSentence ? 0 : 1) + 2 : 0) + answers.length;
}
