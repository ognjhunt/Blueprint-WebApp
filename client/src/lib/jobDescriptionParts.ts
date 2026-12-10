/**
 * Reads a job's description back into the site's own words and the labelled details under them. The form stores one text:
 * the words, then for each filled detail a blank line and "Label: answer" (`composeJobDescription`, `jobDetails.ts`). A
 * page that shows the whole text as one paragraph makes a label read as the site's own sentence, so pages show the words
 * and the details apart with this.
 *
 * Details are read from the end: each trailing paragraph that starts with a known label (any kind's, `jobDetailKinds.ts`)
 * and ": " is a detail, and the first paragraph that does not stops the walk. Anything before that is the words, so an old
 * job, a label the name check changed, or a site that typed "Note: ..." itself shows exactly as it is written.
 */
import { ALL_JOB_DETAIL_LABELS } from "./jobDetailKinds";

export type JobDescriptionDetail = { label: string; answer: string };
export type JobDescriptionParts = { words: string; details: JobDescriptionDetail[] };

/** A sentence end inside the text: `.`, `!` or `?` before a space or the end. */
const SENTENCE_END = /[.!?](?=\s|$)/;

/** The answer as shown: composition closed it with one full stop, so that stop goes only when it is the answer's only
 *  sentence end; any other answer is left exactly as given. */
function shownAnswer(answer: string): string {
  if (!answer.endsWith(".") || answer.endsWith("..")) return answer;
  const open = answer.slice(0, -1);
  return open && !SENTENCE_END.test(open) ? open : answer;
}

function detailOf(paragraph: string): JobDescriptionDetail | null {
  for (const label of ALL_JOB_DETAIL_LABELS) {
    if (!paragraph.startsWith(`${label}: `)) continue;
    const answer = paragraph.slice(label.length + 2).trim();
    return answer ? { label, answer: shownAnswer(answer) } : null;
  }
  return null;
}

export function jobDescriptionParts(text: string): JobDescriptionParts {
  const paragraphs = text.trim().split(/\n[^\S\n]*\n\s*/);
  const details: JobDescriptionDetail[] = [];
  let end = paragraphs.length;
  while (end > 0) {
    const detail = detailOf(paragraphs[end - 1].trim());
    if (!detail) break;
    details.unshift(detail);
    end -= 1;
  }
  if (!details.length) return { words: text.trim(), details: [] };
  return { words: paragraphs.slice(0, end).join("\n\n").trim(), details };
}

/** An answer's text for comparing: lower case, no quote marks, no closing punctuation, single spaces. */
const comparable = (text: string) => text.toLowerCase().replace(/[“”"‘’']/g, "").replace(/\s+/g, " ").trim().replace(/[.!?:;,\s]+$/, "");

/** Whether two texts are the same words, ignoring case, quote marks, final punctuation and extra spaces. */
export const sameAnswerText = (a: string, b: string): boolean => { const left = comparable(a); return left !== "" && left === comparable(b); };

/**
 * The facts without the ones that only repeat a detail shown beside them: a fact whose value (a site's quoted words)
 * is the same text as a detail's answer. Text that merely overlaps ("One shift" and "8 hour shifts") is not a repeat.
 */
export function withoutRepeatedAnswers<T>(facts: readonly T[], valueOf: (fact: T) => string, details: readonly JobDescriptionDetail[]): T[] {
  if (!details.length) return [...facts];
  return facts.filter(fact => !details.some(detail => sameAnswerText(valueOf(fact), detail.answer)));
}
