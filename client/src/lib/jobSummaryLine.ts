/**
 * The job's summary line (owner, 2026-11-29: "cant we just have a small/cheap AI model re-write/phrase the job in a
 * standard way?", then "yes build the standard summary line next"): one job in one shape, so a deployment company
 * scanning many jobs reads each the same way. Four short phrases, shown as four chips: what is done (`action`), what it
 * is done to (`item`), where it comes from (`from`) and where it goes (`to`).
 *
 * Picked, never written. A small model reads the site's sentence exactly as a company already reads it (after the name
 * check, `server/utils/freeTextScreening.ts`) and picks the four phrases out of it (`server/utils/jobSummaryLine.ts`).
 * Plain code then decides whether to trust them (`checkJobSummaryFields`): every word of every phrase must be a word of
 * that text (case, accents, punctuation around it and a trailing "s" or "es" aside), apart from a short closed list of
 * joining words; no phrase may hold "[removed]", a number the text does not hold, or anything the deterministic pass
 * would take out. Anything else and there is no summary: it fails closed, and silently. So the summary holds only words
 * a company can already read in the site's own sentence, put in four labelled slots; nothing is made up and no name can
 * appear. It is always labelled as Blueprint's, always shown beside the site's own words, never in their place, and the
 * site sees it on its own page and can remove it with one press.
 */
import { REMOVED, containsContactDetails, identifyingDetailsRemoved, type KnownSiteIdentity } from "./contactRedaction";

export interface JobSummaryFields {
  action: string;
  item: string;
  from: string | null;
  to: string | null;
}

/** The label over the chips on a company's job page, its card and the PDF. */
export const SUMMARY_LINE_LABEL = "Summary by Blueprint, from the site's words";
/** The label over the chips on the site's own page, under "What companies read". */
export const SUMMARY_LINE_SITE_LABEL = "Blueprint's summary";
/** The site's one press: removes the summary for this exact sentence, for every company at once. */
export const SUMMARY_LINE_REMOVE = "Wrong? Remove it";
export const SUMMARY_LINE_REMOVED = "Removed. Companies see your own words only.";
export const SUMMARY_LINE_REMOVE_FAILED = "We could not remove it just now. Try again.";
/** Each chip's name, for a screen reader and the chip's small caption. */
export const SUMMARY_LINE_SLOTS: Readonly<Record<keyof JobSummaryFields, string>> = { action: "Action", item: "Item", from: "From", to: "To" };

/** The most words each phrase may hold, and the fewest (`from` and `to` may be null). */
export const SUMMARY_LINE_WORDS: Readonly<Record<keyof JobSummaryFields, { min: number; max: number }>> = {
  action: { min: 1, max: 3 }, item: { min: 1, max: 6 }, from: { min: 1, max: 5 }, to: { min: 1, max: 5 },
};
/** The longest phrase, in characters. */
export const SUMMARY_LINE_FIELD_MAX = 60;
/** The words a phrase may hold that the text need not: they join words, they name nothing. Closed list. */
export const SUMMARY_LINE_JOINING_WORDS: ReadonlySet<string> = new Set(["the", "a", "an", "of", "and", "to", "from", "into", "onto",
  "on", "in", "at", "with"]);

/** One word as matching reads it: look-alikes plain, accents dropped, one apostrophe, lower case. */
function foldWord(word: string): string {
  return word.normalize("NFKC").normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[‘’ʼ`´]/g, "'").toLowerCase()
    .replace(/^['-]+|['-]+$/g, "");
}

/** A word and the forms it may be matched by: with a trailing "s" or "es" taken off (a word of four letters or more). */
function formsOf(word: string): string[] {
  if (/\p{N}/u.test(word)) return [word];
  const forms = [word];
  if (word.length >= 4 && word.endsWith("es")) forms.push(word.slice(0, -2));
  if (word.length >= 4 && word.endsWith("s")) forms.push(word.slice(0, -1));
  return forms;
}

const NO_IDENTITY: KnownSiteIdentity = { names: [], addresses: [], contacts: [] };

/** The text's words in order, folded, in runs: a "[removed]" ends a run, so no phrase spans what was taken out. */
function wordRuns(text: string): string[][] {
  return text.split(REMOVED).map(part => part.split(/[^\p{L}\p{N}\p{M}'’ʼ-]+/u).map(foldWord).filter(Boolean)).filter(run => run.length);
}

/** Two words as matching reads them: the same, or the same with a trailing "s" or "es" off either (`formsOf`). */
const sameWord = (a: string, b: string) => formsOf(a).some(form => formsOf(b).includes(form));

/**
 * Whether the phrase's words are a continuous run of the text's words, in their order (finding F-04, owner 2026-11-29): a
 * phrase built from words in different places, or in another order, can say something the site never said.
 */
function continuousRunOf(words: readonly string[], runs: readonly string[][]): boolean {
  return runs.some(run => run.some((_word, at) => at + words.length <= run.length
    && words.every((word, offset) => sameWord(word, run[at + offset]))));
}

/** A negation ("not", "no", "never", "don't", "can't", …): a sentence holding one gets no summary (finding F-04). */
const NEGATION_WORDS: ReadonlySet<string> = new Set(["not", "no", "never", "nor", "neither", "cannot", "dont", "doesnt", "didnt",
  "isnt", "arent", "wasnt", "werent", "cant", "wont", "shouldnt", "mustnt", "havent", "hasnt", "hadnt", "wouldnt", "couldnt"]);
function holdsNegation(text: string): boolean {
  return wordRuns(text).flat().some(word => NEGATION_WORDS.has(word) || /n't$/.test(word));
}

/** A phrase as stored and shown: spacing collapsed, the punctuation around it dropped. Null when it is not a string. */
function tidyPhrase(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * The code check (the model only picks; this decides). `raw` is what the model returned; `text` is exactly the text it
 * read, which is exactly what a company reads of the site's sentence. The phrases, tidied, when every rule holds:
 * - `action` (1 to 3 words) and `item` (1 to 6) are given; `from` and `to` are null or 1 to 5 words; each at most
 *   `SUMMARY_LINE_FIELD_MAX` characters, of letters, digits, spaces, hyphens and apostrophes only (so never "[removed]");
 * - each phrase is a continuous run of the text's words, in their order, never across a "[removed]" (finding F-04, owner
 *   2026-11-29; `foldWord`: case, accents and the punctuation around it aside; a trailing "s" or "es" ignored on either
 *   side, `formsOf`; a word holding a digit only exactly as the text holds it); each phrase holds at least one word that
 *   is not one of `SUMMARY_LINE_JOINING_WORDS`;
 * - the text holds no negation ("not", "no", "never", "don't", …): a summary of "Do not stack cartons" would say the
 *   opposite (F-04);
 * - nothing in a phrase is a contact detail (`containsContactDetails`) or a detail the deterministic pass would take out
 *   (`identifyingDetailsRemoved`, with the site's identity when it is known).
 * Else null: no summary for this text.
 */
export function checkJobSummaryFields(raw: unknown, text: string, known: KnownSiteIdentity | null = null): JobSummaryFields | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof text !== "string" || !text.trim()) return null;
  const source = raw as Record<string, unknown>;
  if (holdsNegation(text)) return null;
  const runs = wordRuns(text);
  const out: Partial<JobSummaryFields> = {};
  for (const slot of ["action", "item", "from", "to"] as const) {
    const given = source[slot];
    const optional = slot === "from" || slot === "to";
    if (optional && (given === null || given === undefined || (typeof given === "string" && !tidyPhrase(given)))) { out[slot] = null; continue; }
    const phrase = tidyPhrase(given);
    if (!phrase || phrase.length > SUMMARY_LINE_FIELD_MAX) return null;
    if (!/^[\p{L}\p{N}\p{M}][\p{L}\p{N}\p{M}'’ʼ\- ]*$/u.test(phrase)) return null;
    const words = phrase.split(" ").map(foldWord).filter(Boolean);
    const limits = SUMMARY_LINE_WORDS[slot];
    if (words.length < limits.min || words.length > limits.max) return null;
    // A continuous run of the text's words, in their order (F-04), holding at least one word that is not a joining word.
    if (!continuousRunOf(words, runs) || words.every(word => SUMMARY_LINE_JOINING_WORDS.has(word))) return null;
    if (containsContactDetails(phrase) || identifyingDetailsRemoved(phrase, known ?? NO_IDENTITY)) return null;
    out[slot] = phrase;
  }
  return out as JobSummaryFields;
}

/** Whether a value is a summary as a page receives it (four slots, the two required ones non-empty). */
export function isJobSummaryFields(value: unknown): value is JobSummaryFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const optional = (slot: unknown) => slot === null || (typeof slot === "string" && slot.length > 0);
  return typeof item.action === "string" && item.action.length > 0 && typeof item.item === "string" && item.item.length > 0
    && optional(item.from) && optional(item.to);
}

/** The summary as one plain sentence (the PDF, a screen reader): "Stack sealed cartons, from conveyor, to pallet." */
export function jobSummaryPlainText(fields: JobSummaryFields): string {
  const action = fields.action.charAt(0).toUpperCase() + fields.action.slice(1);
  return `${[`${action} ${fields.item}`, fields.from ? `from ${fields.from}` : null, fields.to ? `to ${fields.to}` : null]
    .filter(Boolean).join(", ")}.`;
}
