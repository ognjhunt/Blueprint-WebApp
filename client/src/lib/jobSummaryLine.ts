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
 *
 * Each chip must also read as a short label for its slot (owner, 2026-12-01: "some of the icons on the cards seem 'off'
 * (itself until 5am — like whats going on here) — we should be using AI/agents wherever possible / for checking as well as
 * doing work"): inside one sentence, no small word at either end, a few words only, an action that starts as a verb does,
 * a place that is not a weight or a time (`jobSummaryCheck`). A place that fails is dropped; an action or item that fails
 * leaves no summary. Then a second small model reads the same text and the chips, and plain code drops each chip it says
 * is no sensible label (`server/utils/jobSummaryReview.ts`). Every read checks a stored summary again with these rules.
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

/**
 * The most words each phrase may hold, and the fewest (`from` and `to` may be null). Owner, 2026-12-01 ("some of the icons
 * on the cards seem 'off'"): a chip is a short label, so an action of up to three words, an item of up to five, a place of
 * up to four.
 */
export const SUMMARY_LINE_WORDS: Readonly<Record<keyof JobSummaryFields, { min: number; max: number }>> = {
  action: { min: 1, max: 3 }, item: { min: 1, max: 5 }, from: { min: 1, max: 4 }, to: { min: 1, max: 4 },
};
/** The longest phrase, in characters. */
export const SUMMARY_LINE_FIELD_MAX = 60;
/** The words a phrase may hold that the text need not: they join words, they name nothing. Closed list. */
export const SUMMARY_LINE_JOINING_WORDS: ReadonlySet<string> = new Set(["the", "a", "an", "of", "and", "to", "from", "into", "onto",
  "on", "in", "at", "with"]);

/**
 * Small words a chip never starts or ends with (owner, 2026-12-01: chips such as "itself until 5 am" and "warehouse floors
 * every night after the"): articles and other pointing words, pronouns, forms of "be", "have" and "do" and the modal
 * verbs, prepositions, conjunctions, and words of time or frequency. They join or point; a label that starts or ends with
 * one is a piece cut out of a sentence. Closed list. Not here: "up", "down", "off", "out", "away", "back" and "over",
 * which end an action ("Pick up").
 */
export const SUMMARY_LINE_EDGE_WORDS: ReadonlySet<string> = new Set([
  "the", "a", "an", "this", "that", "these", "those", "each", "every", "all", "any", "some", "our", "their", "its", "my", "your",
  "his", "her", "whose",
  "it", "itself", "they", "them", "themselves", "we", "us", "he", "she", "him", "i", "you", "one", "which", "who", "whom", "what",
  "there", "here", "where",
  "is", "are", "was", "were", "be", "been", "being", "am", "has", "have", "had", "do", "does", "did", "will", "would", "can",
  "could", "should", "must", "may", "might", "shall",
  "of", "to", "from", "into", "onto", "on", "in", "at", "with", "without", "by", "for", "about", "after", "before", "until", "till",
  "during", "between", "through", "per", "via", "within", "across", "along", "around", "toward", "towards", "than",
  "and", "or", "but", "nor", "so", "then", "if", "when", "while", "as", "because", "once", "whether",
  "approximately", "roughly", "daily", "nightly", "weekly", "hourly",
]);

/** Number words and fractions: an action never starts with one ("Two pallets"), and none alone is a place ("into thirds"). */
const NUMBER_WORDS: ReadonlySet<string> = new Set(["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "twenty", "thirty", "forty", "fifty", "hundred", "thousand", "dozen", "half", "halves", "first",
  "second", "third", "thirds", "quarter", "quarters"]);

/** Units of weight, size or speed that name no place, whatever is around them. */
const UNIT_WORDS: ReadonlySet<string> = new Set(["lb", "lbs", "kg", "kgs", "kilogram", "kilograms", "oz", "ounce", "ounces",
  "gram", "grams", "tonne", "tonnes", "mm", "cm", "km", "ft", "mph", "kph", "percent", "pct"]);
/**
 * Units that name no place when a count comes before them ("5 m", "3 feet", "30 seconds", "twice a day"); without one
 * they may be part of a place ("foot of the stairs", "second floor", "day room").
 */
const UNITS_AFTER_A_COUNT: ReadonlySet<string> = new Set(["m", "g", "t", "foot", "feet", "inch", "inches", "pound", "pounds",
  "kilo", "kilos", "ton", "tons", "meter", "meters", "metre", "metres", "liter", "liters", "litre", "litres", "second", "seconds",
  "sec", "secs", "day", "days", "shift", "shifts", "time", "times", "x"]);
/** Words that count what follows them, as a number does ("a day", "per shift"). */
const COUNTING_WORDS: ReadonlySet<string> = new Set(["a", "an", "per", "each", "every"]);
/** Words of a time of day, a length of time or how often: never a place ("until 5 am", "every night", "an hour"). */
const TIME_WORDS: ReadonlySet<string> = new Set(["am", "pm", "noon", "midnight", "morning", "mornings", "afternoon", "afternoons",
  "evening", "evenings", "night", "nights", "overnight", "tonight", "today", "tomorrow", "weekday", "weekdays", "weekend",
  "weekends", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "daily", "nightly", "weekly",
  "hourly", "every", "per", "until", "till", "after", "before", "during", "while", "when", "o'clock", "oclock", "minute",
  "minutes", "min", "mins", "hour", "hours", "hr", "hrs", "week", "weeks", "month", "months", "year", "years"]);
/** A number and its unit written as one word: "11lb", "5am", "30s", "2.5kg". */
const NUMBER_WITH_UNIT = /^\d+(?:[.,]\d+)?(?:lbs?|kgs?|g|oz|mm|cm|m|km|ft|in|am|pm|h|hrs?|mins?|s|secs?|x|%)$/;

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

/** A stretch of text as words in order, folded. */
const wordsOf = (part: string) => part.split(/[^\p{L}\p{N}\p{M}'’ʼ-]+/u).map(foldWord).filter(Boolean);

/** The text's words in order, folded, in runs: a "[removed]" ends a run, so no phrase spans what was taken out. */
function wordRuns(text: string): string[][] {
  return text.split(REMOVED).map(wordsOf).filter(run => run.length);
}

/**
 * Where one sentence ends and the next starts (owner, 2026-12-01: "11 lb They arrive about"): a full stop, question mark or
 * exclamation mark (a closing quote or bracket after it aside) followed by space and a capital letter, or a line break.
 */
const SENTENCE_END = /([.?!…]["'”’)\]]*)\s+(?=["'“‘(\[]*\p{Lu})/gu;

/** The text's words in runs that each stay inside one sentence (and, as `wordRuns`, never span a "[removed]"). */
export function sentenceRuns(text: string): string[][] {
  return text.split(REMOVED).flatMap(part => part.replace(SENTENCE_END, "$1\n").split(/[\r\n\u2028\u2029]+/))
    .map(wordsOf).filter(run => run.length);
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

/* ------------------------------------------------------------------------------------------- what a chip is (2026-12-01) */

/** Whether the phrase is a run of words inside one sentence of the text: never across a full stop and a capital, or a line break. */
export function staysInOneSentence(words: readonly string[], text: string): boolean {
  return continuousRunOf(words, sentenceRuns(text));
}

/** The small word a phrase starts or ends with (`SUMMARY_LINE_EDGE_WORDS`), or null when it starts and ends with a word that names something. */
export function edgeSmallWord(words: readonly string[]): string | null {
  if (!words.length) return null;
  const first = words[0], last = words[words.length - 1];
  return SUMMARY_LINE_EDGE_WORDS.has(first) ? first : SUMMARY_LINE_EDGE_WORDS.has(last) ? last : null;
}

/** Whether the phrase holds no more words than its slot allows, and at least one (`SUMMARY_LINE_WORDS`). */
export function withinWordLimit(slot: keyof JobSummaryFields, words: readonly string[]): boolean {
  const limits = SUMMARY_LINE_WORDS[slot];
  return words.length >= limits.min && words.length <= limits.max;
}

const isNumberWord = (word: string) => /\p{N}/u.test(word) || NUMBER_WORDS.has(word);

/**
 * Whether the action starts as a verb phrase does, kept simple: its first word is neither a small word
 * (`SUMMARY_LINE_EDGE_WORDS`) nor a number ("11 lb", "Two pallets"). Plain code cannot tell a verb; the reviewer reads the rest.
 */
export function actionStartsWithAVerb(words: readonly string[]): boolean {
  return words.length > 0 && !SUMMARY_LINE_EDGE_WORDS.has(words[0]) && !isNumberWord(words[0]);
}

/**
 * Whether a "from" or "to" phrase can read as a place: it is not a weight, a size, a time or how often ("11 lb", "5 am",
 * "every night", "20 minutes"), and not a number alone. "Dock 4" and "conveyor 3" are places; "foot of the stairs" is one.
 */
export function readsAsPlace(words: readonly string[]): boolean {
  if (!words.length || words.every(isNumberWord)) return false;
  return !words.some((word, at) => UNIT_WORDS.has(word) || TIME_WORDS.has(word) || NUMBER_WITH_UNIT.test(word)
    || (at > 0 && (isNumberWord(words[at - 1]) || COUNTING_WORDS.has(words[at - 1])) && UNITS_AFTER_A_COUNT.has(word)));
}

/* ------------------------------------------------------------------------------------------- the check */

/** Why a phrase was not kept. The first five: the model did not copy the site's words, and nothing of the pick is kept. */
export type SummaryLineRule =
  | "not_a_phrase" | "too_many_characters" | "not_a_run_of_the_text" | "joining_words_only" | "identifying_detail"
  | "negation" | "crosses_a_sentence" | "small_word_at_edge" | "too_many_words" | "action_not_a_verb" | "not_a_place";
/** The rules that refuse the whole pick (the words are not the site's own, or say what it never said): no summary at all. */
const WHOLE_PICK_RULES: ReadonlySet<SummaryLineRule> = new Set(["not_a_phrase", "too_many_characters", "not_a_run_of_the_text",
  "joining_words_only", "identifying_detail", "negation"]);

/**
 * The check's result: the phrases kept (null: no summary), the places dropped and why, and why the pick was refused. A
 * dropped place, and an action or item refused for its shape, carry the phrase: words of the text a company reads, every
 * other rule passed. A pick refused because its words are not the site's own carries only the rule: nothing of it is kept.
 */
export type JobSummaryCheck = { fields: JobSummaryFields | null;
  dropped: Array<{ slot: "from" | "to"; rule: SummaryLineRule; phrase: string }>;
  refusal: { slot: keyof JobSummaryFields | null; rule: SummaryLineRule; phrase?: string } | null };

/** The first rule a phrase breaks, or null when it is kept. `phrase` is tidied; `words` its folded words. */
function phraseFails(slot: keyof JobSummaryFields, phrase: string, text: string, runs: readonly string[][],
  known: KnownSiteIdentity | null): SummaryLineRule | null {
  // The site's own words, copied: else the whole pick is refused.
  if (phrase.length > SUMMARY_LINE_FIELD_MAX) return "too_many_characters";
  if (!/^[\p{L}\p{N}\p{M}][\p{L}\p{N}\p{M}'’ʼ\- ]*$/u.test(phrase)) return "not_a_phrase";
  const words = phrase.split(" ").map(foldWord).filter(Boolean);
  if (!words.length) return "not_a_phrase";
  if (!continuousRunOf(words, runs)) return "not_a_run_of_the_text";
  if (words.every(word => SUMMARY_LINE_JOINING_WORDS.has(word))) return "joining_words_only";
  if (containsContactDetails(phrase) || identifyingDetailsRemoved(phrase, known ?? NO_IDENTITY)) return "identifying_detail";
  // A short label for its slot (owner, 2026-12-01): else the chip is dropped, and an action or item drops the summary.
  if (!staysInOneSentence(words, text)) return "crosses_a_sentence";
  if (edgeSmallWord(words)) return "small_word_at_edge";
  if (!withinWordLimit(slot, words)) return "too_many_words";
  if (slot === "action" && !actionStartsWithAVerb(words)) return "action_not_a_verb";
  if ((slot === "from" || slot === "to") && !readsAsPlace(words)) return "not_a_place";
  return null;
}

/**
 * The code check (the model only picks; this decides), with its reasons. `raw` is what the model returned; `text` is
 * exactly the text it read, which is exactly what a company reads of the site's sentence.
 *
 * The whole pick is refused (no summary), as since 2026-11-29, when the text holds a negation ("Do not stack cartons"
 * would read the opposite, F-04), when `action` or `item` is missing, or when any phrase is not the site's own words:
 * longer than `SUMMARY_LINE_FIELD_MAX` characters or holding anything but letters, digits, spaces, hyphens and
 * apostrophes (so never "[removed]"); not a continuous run of the text's words in their order, never across a "[removed]"
 * (F-04; `foldWord`: case, accents and the punctuation around it aside; a trailing "s" or "es" ignored on either side,
 * `formsOf`; a word holding a digit only exactly as the text holds it); only `SUMMARY_LINE_JOINING_WORDS`; or a contact
 * detail or a detail the deterministic pass would take out (`identifyingDetailsRemoved`, with the site's identity when known).
 *
 * Then each phrase must read as a short label for its slot (owner, 2026-12-01: "some of the icons on the cards seem
 * 'off'"): inside one sentence (`staysInOneSentence`), not starting or ending with a small word (`edgeSmallWord`), within
 * its word limit (`withinWordLimit`), an action starting as a verb does (`actionStartsWithAVerb`), and a place that is
 * not a weight, a size or a time (`readsAsPlace`). A `from` or `to` that fails is dropped; an `action` or `item` that
 * fails leaves no summary.
 */
export function jobSummaryCheck(raw: unknown, text: string, known: KnownSiteIdentity | null = null): JobSummaryCheck {
  const refused = (slot: keyof JobSummaryFields | null, rule: SummaryLineRule): JobSummaryCheck => ({ fields: null, dropped: [], refusal: { slot, rule } });
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof text !== "string" || !text.trim()) return refused(null, "not_a_phrase");
  const source = raw as Record<string, unknown>;
  if (holdsNegation(text)) return refused(null, "negation");
  const runs = wordRuns(text);
  const out: Partial<JobSummaryFields> = {};
  const dropped: JobSummaryCheck["dropped"] = [];
  let shapeRefusal: JobSummaryCheck["refusal"] = null;
  for (const slot of ["action", "item", "from", "to"] as const) {
    const given = source[slot];
    const optional = slot === "from" || slot === "to";
    if (optional && (given === null || given === undefined || (typeof given === "string" && !tidyPhrase(given)))) { out[slot] = null; continue; }
    const phrase = tidyPhrase(given);
    const rule = phrase ? phraseFails(slot, phrase, text, runs, known) : "not_a_phrase";
    if (rule && WHOLE_PICK_RULES.has(rule)) return refused(slot, rule);
    if (rule && optional) { dropped.push({ slot, rule, phrase: phrase! }); out[slot] = null; continue; }
    if (rule) { shapeRefusal ??= { slot, rule, phrase: phrase! }; continue; }
    out[slot] = phrase!;
  }
  // An action or item that is no label: no summary (every phrase was still read, so a pick that is not the site's own
  // words is refused as such whichever slot shows it).
  if (shapeRefusal) return { fields: null, dropped: [], refusal: shapeRefusal };
  return { fields: out as JobSummaryFields, dropped, refusal: null };
}

/** The phrases the code check keeps (`jobSummaryCheck`), or null: no summary for this text. */
export function checkJobSummaryFields(raw: unknown, text: string, known: KnownSiteIdentity | null = null): JobSummaryFields | null {
  return jobSummaryCheck(raw, text, known).fields;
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
