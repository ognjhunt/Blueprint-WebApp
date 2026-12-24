/**
 * Answers the site's own description already states (owner, 2026-12-02: "remove friction"; "Don't make things up").
 *
 * The job's brief, in the same one model call (`server/agents/tasks/job-brief.ts`), names for each of nine facts the exact
 * words of the description that state it: the heaviest item, the size, how often, the hours (what deployment-offer
 * matching reads, `pilotOfferFit.ts`), where the load is picked up, and the four business questions (owner, 2026-12-07:
 * when the site wants the job, whether it is approved, the site's part in the decision, how many people do the job). The
 * model never gives a value. Plain code here
 * keeps a fact only when its words are in the description word for word (case and spacing aside, never part of a word
 * or a number) and the value parses from those words alone:
 *
 * - weight: a number and a unit, pounds or kilograms ("each up to 30 lb"); the larger of a range; stored as typed
 *   (`30lb`, or `14` for kilograms). Never a lower bound ("over 30 lb"), an average or a unit it would have to convert;
 * - size: lengths with their unit ("16 x 12 x 10 in"), the longest one, in the size question's own bands, read with that
 *   question's own equivalences (1 ft is 30 cm, 2 ft is 60 cm). Never a length the band cannot be sure of;
 * - rate: a count per hour, minute or second ("about 200 an hour", "12 a minute", "every 30 seconds"), in the
 *   times-an-hour bands. A count per shift or per day only when no length of a shift could move it out of its band
 *   ("40 a shift" is fewer than 60 an hour however long the shift); "about 400 a shift" depends on how long the shift
 *   is, which the description does not say, so it is not kept and the question is still asked;
 * - hours: one shift, two shifts, three shifts or around the clock ("24/7"), or 8, 16 or 24 hours a day;
 * - pickup: a conveyor, or a cart or mobile robot, that the load is taken from ("from the end of conveyor 3"), never one
 *   it is put on;
 * - timing: as soon as possible, within three months, this year, or just looking, in a few plain phrases; anything else
 *   is not read;
 * - funding: approved, planned, or not yet; a negation flips it ("not approved yet" is never "approved") and a condition
 *   ("if approved", "once approved") or two different answers blocks it;
 * - decider: "I decide", "I recommend" (or a manager decides), or gathering options; anything hedged is not read;
 * - people: a count of people, workers, staff, operators or employees who do the job, in the people bands. Never a count
 *   of something else (cartons, robots, shifts), a bound, a rate or people who are only nearby.
 *
 * The four business facts are stored only as the site's answer on `job_facts`: never written into the brief's rows, title
 * or summary, and never sent to the Pipeline.
 *
 * Anything else, a fact named twice, or words that do not say the value plainly, and the fact is simply not read: the
 * site is asked it, as before. A value kept is stored as the site's answer with its words (`fromDescription` on
 * `job_facts`); companies read it like any of the site's answers, and the site sees it as "We read" and can change or
 * remove it (`WeRead`). It never replaces an answer the site gave itself.
 */
import {
  DESCRIPTION_QUOTE_MAX, DESCRIPTION_READ_KEYS, KG_PER_LB, isJobFactCode, sameFactKeys, sanitizeJobFacts, timingYearOf, type DescriptionReadKey, type JobFactKey,
  type JobFacts,
} from "./jobFacts";
import { saidPerWorker } from "./numbersFromWords";
import { numericShiftLength, statedWorkOf } from "./workCriteria";

/** The facts the brief may read from the description, by the names its answer uses. */
export const DESCRIPTION_FACTS = ["weight", "size", "rate", "hours", "pickup", "timing", "funding", "decider", "people"] as const;
export type DescriptionFact = (typeof DESCRIPTION_FACTS)[number];
/** The catalog question each fact is stored as the answer to. */
export const DESCRIPTION_FACT_KEY: Readonly<Record<DescriptionFact, DescriptionReadKey>> = {
  weight: "maxLoadedWeightKg", size: "size", rate: "perHour", hours: "hours", pickup: "pickupHandoff",
  timing: "timing", funding: "funding", decider: "deciderRole", people: "peopleOnJob",
};

/** One fact read from the description: the catalog question, the code stored as its answer, and the words it was read from. */
export type DescriptionRead = { key: DescriptionReadKey; code: string; quote: string };

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const ALNUM = /[\p{L}\p{N}]/u;
const DIGIT = /\d/;

/** Whether text either side of a match cuts a word or a number in two ("30 lb" inside "130 lb" or "1.30 lb"). */
function cutsAWord(neighbour: string | undefined, beyond: string | undefined, edge: string): boolean {
  if (!neighbour) return false;
  if (ALNUM.test(neighbour) && ALNUM.test(edge)) return true;
  return /[.,]/.test(neighbour) && DIGIT.test(beyond ?? "") && DIGIT.test(edge);
}

/**
 * Whether the words are in the description word for word: case aside, any run of spaces read as one, and never part of
 * a longer word or number.
 */
export function quoteInDescription(quote: string, description: string): boolean {
  const needle = oneLine(quote).toLowerCase();
  const text = oneLine(description).toLowerCase();
  if (needle.length < 2) return false;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    if (!cutsAWord(text[at - 1], text[at - 2], needle[0]) && !cutsAWord(text[end], text[end + 1], needle[needle.length - 1])) return true;
  }
  return false;
}

const NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const numberOf = (text: string) => Number(text.replace(/,/g, ""));
/** Words that say a weight or a size is not the heaviest or the biggest: a typical or the smallest one. */
const NOT_PLAIN = /\b(?:average|avg|typical(?:ly)?|usually|mostly|normally|lightest|smallest|minimum)\b/i;
const NEGATED = /\b(?:not|no|never|isn'?t|aren'?t|doesn'?t|don'?t|without)\b/i;
/** A bound just before a figure: at least it, or more than it (strict), and under it (strict) or at most it. */
const AT_LEAST_BEFORE = /\b(?:at least|min(?:imum)?(?: of)?|from)\s*$/i;
const MORE_THAN_BEFORE = /\b(?:over|above|more than|heavier than|longer than|bigger than|larger than|in excess of|upwards of)\s*$/i;
const LESS_THAN_BEFORE = /\b(?:under|below|less than|fewer than|lighter than|shorter than|smaller than)\s*$/i;

/**
 * Words that make a fact a maybe, not a statement ("if approved", "might start this year", "we hope", "in principle"), words
 * that put it in the past ("used to", "last year", "were", "was", "laid off"), a negation the plain `NEGATED` list misses
 * ("impossible", "too late", "cannot"), and a question ("approved?"). Every reader judges these; `readDescriptionFacts` judges
 * them on the whole clause around the quote, not only on the quote (stress test, 2026-12-08: "40 pounds, not 50 pounds",
 * "we used to run three shifts", "maybe 100 an hour, we are not sure"). When one is there the fact is not read: the site is asked.
 */
const HEDGED = /\b(?:if|unless|whether|maybe|perhaps|might|could|depends?|depending|hopefully|hope|hopes|hoping|ideally|in principle|probably|possibly|someday|eventually|not sure|unsure|uncertain)\b/i;
const PAST = /\b(?:used to|last (?:year|month|week|quarter|season|summer|winter)|previously|formerly|were|was|ago|had been|no longer|laid off|quit|resigned|fired)\b/i;
const ALSO_NEGATED = /\b(?:impossible|too late|cannot|can'?t|won'?t|unable)\b/i;
/** A figure said as not the one ("not 50 pounds", "no more than 2 ft"): a contrast, which is no answer and says nothing of the others. */
const NOT_A_FIGURE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:not|no)\s+(?:(?:more than|less than|about|around|just|only)\s+)?${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?(?:\s*[\p{L}"'’″′/]+){0,2}`, "giu");
/** The figure said as a total ("total 400 lb", "400 lb in total"), which is not the heaviest item. */
const TOTAL_FIGURE = new RegExp(String.raw`\b(?:total|combined|altogether|overall|in all)\b[^,;.]{0,20}?${NUMBER}\s*(?:lbs?|pounds?|kgs?|kilos?|kilograms?)(?![\p{L}\p{N}])|${NUMBER}\s*(?:lbs?|pounds?|kgs?|kilos?|kilograms?)\s*(?:in total|total|combined|altogether|in all)\b`, "giu");

/** Whether words say the fact as a maybe, a past, a question or a negation. `figures`: a contrast "not 50 pounds" is set aside first. */
function unsure(words: string, options: { figures?: boolean; extraHedge?: RegExp } = {}): boolean {
  const text = options.figures ? words.replace(NOT_A_FIGURE, " ") : words;
  return HEDGED.test(text) || PAST.test(text) || ALSO_NEGATED.test(text) || /\?\s*$/.test(words) || Boolean(options.extraHedge?.test(text));
}
const negatedIn = (words: string, figures = false) => NEGATED.test(figures ? words.replace(NOT_A_FIGURE, " ") : words);

/* ------------------------------------------------------------------------------------------------------- fractions */

const VULGAR_FRACTIONS: Readonly<Record<string, string>> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3",
  "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };
/** The bottom numbers a ruler or a pallet count has; any other proper fraction is not guessed at. */
const PARTS_OF_ONE = new Set([2, 3, 4, 8, 16, 32, 64]);
const commonDivisor = (a: number, b: number): number => b ? commonDivisor(b, a % b) : a;
/** A fraction, with the whole number before it when there is one ("48 1/2", "48-1/2", "3/4"), never part of a list. */
const FRACTION = /(^|[^\d./])(?:(\d+)(?:\s+|\s*-\s*))?(\d+)\s*\/\s*(\d+)(?![\d/]|\.\d)/g;

/**
 * The words with each fraction as one decimal figure, so its bottom number is never read as the figure; null when a
 * proper fraction is not one a ruler has. "24/7" and "16/12/10" are no fractions and stay as they are.
 */
function wholeFigures(words: string): string | null {
  const spelled = words.replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, mark => ` ${VULGAR_FRACTIONS[mark]} `);
  let unread = false;
  const figures = spelled.replace(FRACTION, (match: string, lead: string, whole: string | undefined, top: string, bottom: string) => {
    const [a, b] = [Number(top), Number(bottom)];
    if (a >= b) return match;
    if (!PARTS_OF_ONE.has(b) || commonDivisor(a, b) !== 1) { unread = true; return match; }
    return `${lead}${Number((Number(whole ?? 0) + a / b).toFixed(6))}`;
  });
  return unread ? null : figures;
}

/* --------------------------------------------------------------------------------------------------------- weight */

const WEIGHT = new RegExp(String.raw`(${NUMBER})(?:\s*(?:-|–|to|or|and)\s*(${NUMBER}))?\s*-?\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)(?![\p{L}\p{N}])`, "giu");

/** The heaviest item, as the site would type it: the larger figure of the words, in their own unit; null when not plain. */
export function weightFromWords(allWords: string): string | null {
  if (NOT_PLAIN.test(allWords) || /\d\s*\+/.test(allWords) || unsure(allWords, { figures: true }) || negatedIn(allWords, true)) return null;
  // A contrast ("not 50 pounds") and a total ("total 400 lb") are no item's weight: set aside, same length so places hold.
  const words = allWords.replace(NOT_A_FIGURE, m => " ".repeat(m.length)).replace(TOTAL_FIGURE, m => " ".repeat(m.length));
  let heaviest: { kg: number; code: string } | null = null;
  for (const match of words.matchAll(WEIGHT)) {
    const before = words.slice(0, match.index);
    // A figure read from the tail of another ("1/2 lb" as 2, ".5 kg" as 5): the words do not settle the weight.
    if (/[\d.,/]$/.test(before)) return null;
    // "over 30 lb" says nothing of the heaviest; "under 30 lb" is read as its own figure only when said "up to".
    if (!match[2] && (AT_LEAST_BEFORE.test(before) || MORE_THAN_BEFORE.test(before) || LESS_THAN_BEFORE.test(before))) return null;
    const pounds = /^(?:lb|pound)/i.test(match[3]);
    for (const figure of [match[1], match[2]]) {
      if (!figure) continue;
      const value = numberOf(figure);
      const kg = pounds ? value * KG_PER_LB : value;
      if (!heaviest || kg > heaviest.kg) heaviest = { kg, code: `${value}${pounds ? "lb" : ""}` };
    }
  }
  return heaviest && isJobFactCode("maxLoadedWeightKg", heaviest.code) ? heaviest.code : null;
}

/* ----------------------------------------------------------------------------------------------------------- size */

/**
 * Centimetres per unit. Inches and feet are read as the size question's own labels say them ("Under 30 cm (1 ft)",
 * "30 to 60 cm (1 to 2 ft)"), so a site that wrote "2 ft" is in the band that says "2 ft".
 */
const LENGTH_CM: Readonly<Record<string, number>> = {
  mm: 0.1, millimeter: 0.1, millimeters: 0.1, millimetre: 0.1, millimetres: 0.1,
  cm: 1, centimeter: 1, centimeters: 1, centimetre: 1, centimetres: 1,
  m: 100, meter: 100, meters: 100, metre: 100, metres: 100,
  in: 2.5, inch: 2.5, inches: 2.5, "\"": 2.5, "”": 2.5, "″": 2.5,
  ft: 30, foot: 30, feet: 30, "'": 30, "’": 30, "′": 30,
};
/** Units that are also common words ("in", "m"): a unit only before the end, a symbol, a dimension word or another figure. */
const AMBIGUOUS_UNITS = new Set(["in", "m"]);
const DIMENSION_WORDS = new Set(["long", "wide", "tall", "high", "deep", "across", "x", "by", "each", "square", "on"]);
const CONNECTORS = new Set(["x", "×", "by", "-", "–", "to", "and", "or", ",", "/"]);
const TOKEN = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)|(\p{L}+)|(\S)/gu;

type Token = { text: string; index: number; kind: "number" | "word" | "symbol" };
function tokensOf(words: string): Token[] {
  return [...words.matchAll(TOKEN)].map(match => ({ text: match[0].toLowerCase(), index: match.index ?? 0,
    kind: match[1] ? "number" as const : match[2] ? "word" as const : "symbol" as const }));
}

const SIZE_BANDS = (cm: number) => cm < 30 ? "under_30cm" : cm <= 60 ? "30_60cm" : "over_60cm";

/** The biggest item's band on its longest side, from lengths with their units; null when the words do not settle it. */
export function sizeFromWords(allWords: string): string | null {
  if (NOT_PLAIN.test(allWords) || unsure(allWords, { figures: true }) || negatedIn(allWords, true)) return null;
  const words = wholeFigures(allWords)?.replace(NOT_A_FIGURE, m => " ".repeat(m.length));
  if (words === undefined) return null;
  const tokens = tokensOf(words);
  /** `partOf`: the larger part of one length said in two parts ("6" of "2 ft 6 in"), added to it in centimetres. */
  type Piece = { value: number; unit: string | null; partOf?: Piece; extraCm?: number };
  const groups: Array<{ start: number; pieces: Piece[] }> = [];
  let current: { start: number; pieces: Piece[]; open: boolean } | null = null;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const last = current?.pieces[current.pieces.length - 1];
    if (token.kind === "number") {
      if (current?.open) { current.pieces.push({ value: numberOf(token.text), unit: null }); current.open = false; }
      // A figure right after one with its unit, nothing between them: the same length's smaller part ("2 ft 6 in").
      else if (current && last?.unit) current.pieces.push({ value: numberOf(token.text), unit: null, partOf: last });
      else { current = { start: token.index, pieces: [{ value: numberOf(token.text), unit: null }], open: false }; groups.push(current); }
      continue;
    }
    if (current && !current.open && last && last.unit === null && Object.hasOwn(LENGTH_CM, token.text)) {
      const next = tokens[index + 1], after = tokens[index + 2];
      const unitHere = !AMBIGUOUS_UNITS.has(token.text) || !next || next.kind === "symbol" || next.text === "x" || DIMENSION_WORDS.has(next.text)
        || (CONNECTORS.has(next.text) && after?.kind === "number")
        // One length in two parts: "1 m 20 cm" (a smaller part follows) and the "in" of "1 ft 2 in" (the smaller part).
        || (next.kind === "number" && Boolean(after) && Object.hasOwn(LENGTH_CM, after!.text) && LENGTH_CM[after!.text] < LENGTH_CM[token.text])
        || (last.partOf?.unit !== undefined && last.partOf.unit !== null && LENGTH_CM[token.text] < LENGTH_CM[last.partOf.unit]);
      if (unitHere) { last.unit = token.text; continue; }
    }
    if (current && !current.open && CONNECTORS.has(token.text)) { current.open = true; continue; }
    current = null;
  }
  let longest: { cm: number; start: number } | null = null;
  for (const group of groups) {
    // A length's smaller part needs its own, smaller unit ("2 ft 6 in", "1 m 20 cm"); anything else ("2 ft 6", "6 in 2 ft")
    // cannot be read reliably, so the words do not settle the size.
    for (const piece of group.pieces) if (piece.partOf) {
      const larger = piece.partOf.unit ? LENGTH_CM[piece.partOf.unit] : 0;
      if (!piece.unit || !(LENGTH_CM[piece.unit] < larger)) return null;
      piece.partOf.extraCm = (piece.partOf.extraCm ?? 0) + piece.value * LENGTH_CM[piece.unit];
    }
    const lengths = group.pieces.filter(piece => !piece.partOf);
    // A figure with no unit of its own takes the next one in its group ("16 x 12 x 10 in"); with none after it, it is no length.
    let unit: string | null = null;
    for (let index = lengths.length - 1; index >= 0; index -= 1) {
      const piece = lengths[index];
      if (piece.unit) unit = piece.unit; else piece.unit = unit;
    }
    for (const piece of lengths) if (piece.unit) {
      const cm = piece.value * LENGTH_CM[piece.unit] + (piece.extraCm ?? 0);
      if (!longest || cm > longest.cm) longest = { cm, start: group.start };
    }
  }
  if (!longest || !(longest.cm > 0)) return null;
  const before = words.slice(0, longest.start);
  if (MORE_THAN_BEFORE.test(before)) return longest.cm >= 60 ? "over_60cm" : null;
  if (AT_LEAST_BEFORE.test(before)) return longest.cm > 60 ? "over_60cm" : null;
  if (LESS_THAN_BEFORE.test(before)) return longest.cm <= 30 ? "under_30cm" : null;
  return SIZE_BANDS(longest.cm);
}

/* ----------------------------------------------------------------------------------------------------------- rate */

/** "k" or "thousand" after a figure is part of it: "1.2k per hour" is 1,200. */
const THOUSANDS = String.raw`(\s*(?:k|thousand)(?![\p{L}\p{N}]))?`;
const RATE = new RegExp(String.raw`(${NUMBER})${THOUSANDS}(?:\s*(?:-|–|to)\s*(${NUMBER})${THOUSANDS})?\s*((?:[\p{L}'’-]+\s+){0,3}?)(?:an?|per|each|every|\/)\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?|shifts?|days?|nights?)(?![\p{L}\p{N}])`, "giu");
const EVERY = new RegExp(String.raw`\bevery\s+(${NUMBER})\s*(seconds?|secs?|minutes?|mins?)(?![\p{L}\p{N}])`, "giu");
/** Words between a count and its time that make it no count of the job ("8 hours a day", "30 lb an hour"). */
const NOT_A_COUNT = /\b(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|shifts?|days?|nights?|weeks?|lbs?|pounds?|kgs?|kilos?|cm|mm|m|km|in|inch(?:es)?|ft|feet|metres?|meters?|million)\b/i;

/** Per hour, from a count per this time: a shift or a day is read as anything from one hour to 24 hours long. */
function perHour(unit: string): { low: number; high: number } {
  if (/^h/i.test(unit)) return { low: 1, high: 1 };
  if (/^m/i.test(unit)) return { low: 60, high: 60 };
  if (/^s(?:ec)/i.test(unit)) return { low: 3600, high: 3600 };
  return { low: 1 / 24, high: 1 };
}
const RATE_BAND = (low: number, high: number) => high < 60 ? "under_60" : low >= 60 && high <= 300 ? "60_300" : low > 300 ? "over_300" : null;
const PLANNED_RATE = /\b(?:target|goal|aim|want|need|require|must|plan|would|should|will|future|desired|expected|estimate|forecast|capacity|per (?:worker|robot|person|line))\b/i;

const COUNT_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const FIGURE = new RegExp(String.raw`(${NUMBER}|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b)`, "giu");
/** After a figure: it measures something or times it, so it counts no things. */
const MEASURE_AFTER = /^\s*-?\s*(?:(?:hours?|hrs?|h|minutes?|mins?|seconds?|secs?|shifts?|days?|nights?|weeks?|lbs?|pounds?|kgs?|kilos?|g|grams?|oz|ounces?|cm|mm|ft|feet|foot|inch(?:es)?|metres?|meters?|x)(?![\p{L}])|by\s+\d|×|["”″])/iu;
/** Before a figure: it names a thing ("conveyor 3"). */
const LABEL_BEFORE = /\b(?:conveyor|line|dock|station|machine|cell|door|number|no\.?)\s*#?\s*$/i;
/** A count that is said but not given. */
const VAGUE_COUNT = /\b(?:dozens?|couple|few|several|many|multiple|handful|hundreds?|thousands?|pairs?|half|batch(?:es)?)\b/i;
/** A few words between a count and "every", none of which hands the figure to people or joins a second count. */
const TIED = /^\s*(?:(?!(?:people|persons?|workers?|staff|operators?|employees?|and|or)\b)[\p{L}'’-]+\s+){0,4}$/iu;

/**
 * How many things "every N minutes" counts, from the same sentence: one when no count is said, the count just before
 * "every" ("10 boxes every 5 minutes"), and null when a count is there that cannot be tied to it.
 */
function countEvery(words: string, at: number, length: number): number | null {
  const before = words.slice(0, at).split(/[.;!?](?=\s|$)/).pop()!;
  const after = words.slice(at + length).split(/[.;!?](?=\s|$)/)[0];
  const counts = (text: string) => [...text.matchAll(FIGURE)].filter(match =>
    !MEASURE_AFTER.test(text.slice(match.index! + match[0].length)) && !LABEL_BEFORE.test(text.slice(0, match.index)));
  const [first, ...rest] = counts(before);
  if (counts(after).length || rest.length) return null;
  if (!first) return VAGUE_COUNT.test(`${before} ${after}`) ? null : 1;
  const between = before.slice(first.index! + first[0].length);
  if (!TIED.test(between) || VAGUE_COUNT.test(between)) return null;
  return /^\d/.test(first[0]) ? numberOf(first[0]) : COUNT_WORDS[first[0].toLowerCase()];
}

/** The times-an-hour band the words settle, whatever the length of a shift or a day; null when they do not. */
export function rateFromWords(allWords: string): string | null {
  if (unsure(allWords, { figures: true }) || negatedIn(allWords, true) || PLANNED_RATE.test(allWords)) return null;
  const words = wholeFigures(allWords);
  if (words === null) return null;
  // Use a shift length only when the same statement explicitly ties it to current output.
  // Never assume eight hours, take the target as today's pace or use a video cycle.
  if (/\b(?:per|each|every|an?|in an?) \d{1,2}(?:\.\d{1,2})?[ -]hour shift\b/i.test(numericShiftLength(words))) {
    const { baseline, criteria } = statedWorkOf(words, "");
    if (baseline?.period !== "shift" || !criteria.shiftHours || criteria.target) return null;
    const hourly = baseline.count / criteria.shiftHours;
    return RATE_BAND(hourly, hourly);
  }
  const bands: Array<string | null> = [];
  for (const match of words.matchAll(RATE)) {
    if (NOT_A_COUNT.test(match[5] ?? "")) continue;
    // "1 to 2k" may mean one to two thousand or one to two: not read.
    if (match[4] && !match[2]) { bands.push(null); continue; }
    if (saidPerWorker(words.slice(0, match.index), words.slice(match.index! + match[0].length))) { bands.push(null); continue; }
    const per = perHour(match[6]);
    const first = numberOf(match[1]) * (match[2] ? 1000 : 1);
    const second = match[3] ? numberOf(match[3]) * (match[4] ? 1000 : 1) : null;
    let low = Math.min(first, second ?? first), high = Math.max(first, second ?? first);
    const before = words.slice(0, match.index);
    if (!second && MORE_THAN_BEFORE.test(before)) { low = first + 1e-9; high = Infinity; }
    else if (!second && AT_LEAST_BEFORE.test(before)) { high = Infinity; }
    else if (!second && LESS_THAN_BEFORE.test(before)) { low = 0; high = first - 1e-9; }
    bands.push(RATE_BAND(low * per.low, high * per.high));
  }
  for (const match of words.matchAll(EVERY)) {
    const each = numberOf(match[1]);
    if (!(each > 0)) { bands.push(null); continue; }
    const count = countEvery(words, match.index!, match[0].length);
    if (count === null) { bands.push(null); continue; }
    const times = count * (/^s/i.test(match[2]) ? 3600 : 60) / each;
    bands.push(RATE_BAND(times, times));
  }
  return bands.length && bands.every(band => band !== null && band === bands[0]) ? bands[0] : null;
}

/* ---------------------------------------------------------------------------------------------------------- hours */

const HOURS: ReadonlyArray<[RegExp, string]> = [
  [/(?:\b24\s*\/\s*7\b|\b24-7\b|\b(?:a)?round[- ]the[- ]clock\b|\ball day and (?:all )?night\b|\b24 (?:hours|hrs) (?:a|per|each) day\b|\b(?:three|3) shifts\b)/i,
    "around_the_clock"],
  [/\b(?:(?:two|2|both) shifts|16 (?:hours|hrs) (?:a|per|each) day)\b/i, "two_shifts"],
  [/\b(?:(?:one|1|a single|single)\s+(?:(?:\d{1,2}|eight|ten|twelve)[- ](?:hour|hr)\s+)?shift(?!s)|an?\s+(?:\d{1,2}|eight|ten|twelve)[- ](?:hour|hr)\s+shift(?!s)|8 (?:hours|hrs) (?:a|per|each) (?:day|night))\b/i,
    "one_shift"],
];

/**
 * A count of shifts said for a week, a month or one day of the week ("three shifts a week", "two shifts on Saturday"), or
 * a part of the shifts ("one of two shifts"): not how many hours a working day runs. Taken out before the hours are read,
 * so hours said beside it still are.
 */
const SHIFT_COUNT = String.raw`(?:\b(?:\d+|one|two|three|both|an?|single)\s+)?(?:(?:\d{1,2}|eight|ten|twelve)[- ](?:hour|hr)\s+)?\bshifts?\b`;
const SHIFTS_NOT_A_DAY = new RegExp([
  String.raw`\bone of (?:the |our )?(?:two|three|2|3) shifts\b`,
  String.raw`${SHIFT_COUNT}\s+(?:(?:a|per|each|every)\s+(?:week|month|weekend)\b|(?:weekly|monthly)\b`
    + String.raw`|on\s+(?:the\s+|a\s+)?(?:weekends?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b)`,
  String.raw`(?:^|[.;,]\s*)(?:(?:each|every|per)\s+(?:week|month)\b|(?:weekly|monthly)\b)[^.;]*?${SHIFT_COUNT}`,
].join("|"), "gi");

/** One shift, two shifts or around the clock, said plainly; null for anything else or more than one of them. */
export function hoursFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words)) return null;
  const aDay = words.replace(SHIFTS_NOT_A_DAY, " ");
  const found = HOURS.filter(([pattern]) => pattern.test(aDay)).map(([, code]) => code);
  return found.length === 1 ? found[0] : null;
}

/* --------------------------------------------------------------------------------------------------------- pickup */

const TAKEN_FROM = new Set(["from", "off"]);
const PREPOSITIONS = new Set(["from", "off", "onto", "into", "to", "on", "at", "in", "toward", "towards", "inside", "beside", "next"]);

/** Where the load is taken from: a conveyor, or a cart or mobile robot, after "from" or "off"; null otherwise. */
export function pickupFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words)) return null;
  const tokens = tokensOf(words).filter(token => token.kind === "word").map(token => token.text);
  const found = new Set<string>();
  tokens.forEach((token, index) => {
    const source = /^conveyors?$/.test(token) ? "conveyor"
      : /^(?:carts?|trolleys?|amrs?|agvs?)$/.test(token) || (token === "mobile" && /^robots?$/.test(tokens[index + 1] ?? "")) ? "mobile" : null;
    if (!source) return;
    // The nearest preposition before it, within a few words: the load is taken from it only after "from" or "off".
    for (let back = index - 1; back >= Math.max(0, index - 6); back -= 1) {
      if (!PREPOSITIONS.has(tokens[back])) continue;
      if (TAKEN_FROM.has(tokens[back])) found.add(source);
      return;
    }
  });
  return found.size === 1 ? [...found][0] : null;
}

/* ------------------------------------------------------------------------------------- the four business questions */

/** The one code every matching phrase gives; null when none matches or two phrases give different codes. */
function onlyCode(words: string, phrases: ReadonlyArray<[RegExp, string]>): string | null {
  const found = new Set(phrases.filter(([pattern]) => pattern.test(words)).map(([, code]) => code));
  return found.size === 1 ? [...found][0] : null;
}

const NOT_AFTER = String.raw`(?![\p{L}\p{N}'’])`;

const TIMING: ReadonlyArray<[RegExp, string]> = [
  [new RegExp(String.raw`\b(?:as soon as possible|asap|right away|immediately)${NOT_AFTER}(?!\s+(?:after|following|before|when|upon))`, "iu"), "asap"],
  [new RegExp(String.raw`\b(?:within (?:three|3) months|in the next month or two|next month)${NOT_AFTER}`, "iu"), "3_months"],
  [new RegExp(String.raw`\b(?:this year|by the end of the year)${NOT_AFTER}`, "iu"), "this_year"],
  [new RegExp(String.raw`\b(?:just looking|just exploring|researching options)${NOT_AFTER}`, "iu"), "just_looking"],
];

/** When the site wants the job, from a few plain phrases; null for anything else, a negation, a maybe or two answers. */
export function timingFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words)) return null;
  return onlyCode(words, TIMING);
}

/** "not approved (yet)", "no budget (yet)", "not yet approved" and the like: the answer is "not yet", flipped by the negation. */
const NOT_YET = /\b(?:not (?:yet )?(?:approved|budgeted|funded)(?: yet)?|no budget(?: yet)?|no funding(?: yet)?)(?![\p{L}\p{N}])/giu;
const FUNDING: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:approved|budgeted|funded)(?![\p{L}\p{N}])/iu, "approved"],
  [/\b(?:planned|planning to budget|in next year['’]s budget)(?![\p{L}\p{N}'’])/iu, "planned"],
];
/** A condition or a part: "once approved", "partly funded" say nothing plain. */
const FUNDING_BLOCKED = /\b(?:once|when|until|after|before|pending|awaiting|waiting|needs?|needed|subject|partly|partially|half|almost|nearly)\b/i;

/** A funding that is over: "cancelled", "ended", "expired", "withdrawn". */
const FUNDING_ENDED = /\b(?:ended|cancell?ed|expired|withdrawn|lost|rejected|denied)\b/i;

/** Whether the job is approved to go ahead: approved, planned, or not yet; null when the words do not say it plainly. */
export function fundingFromWords(words: string): string | null {
  if (unsure(words, { extraHedge: FUNDING_ENDED }) || FUNDING_BLOCKED.test(words)) return null;
  const negated = NOT_YET.test(words);
  NOT_YET.lastIndex = 0;
  // What is left once the "not yet" phrases are taken out: any negation still there blocks, so "not planned" is never read.
  const rest = words.replace(NOT_YET, " ");
  if (negated) return NEGATED.test(rest) || FUNDING.some(([pattern]) => pattern.test(rest)) ? null : "not_yet";
  if (NEGATED.test(rest)) return null;
  return onlyCode(rest, FUNDING);
}

const DECIDER: ReadonlyArray<[RegExp, string]> = [
  [new RegExp(String.raw`\b(?:i decide|i (?:make|take) the (?:final )?decision|my (?:final )?decision|i(?:'|’)?m the decision[- ]?maker)${NOT_AFTER}`, "iu"), "decide"],
  [new RegExp(String.raw`\b(?:i recommend|i(?:'|’)ll recommend|i will recommend|my (?:manager|boss|director|supervisor) decides)${NOT_AFTER}`, "iu"), "recommend"],
  [new RegExp(String.raw`\b(?:gathering options|looking at options)${NOT_AFTER}`, "iu"), "gathering"],
];

/** The site's part in the decision: decide, recommend or gathering options; null for anything else or a maybe. */
export function deciderFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words)) return null;
  return onlyCode(words, DECIDER);
}

const COUNT = String.raw`\d{1,4}|${Object.keys(COUNT_WORDS).join("|")}`;
/** The people who do the job: only these nouns, with at most one plain word before ("3 trained operators"). */
const PEOPLE_ADJECTIVE = String.raw`(?:(?:full[- ]time|part[- ]time|trained|skilled|dedicated|temp(?:orary)?|human|manual|regular)\s+)?`;
const PEOPLE = new RegExp(String.raw`(?<![\p{L}\p{N}.,/-])(?:(?:a|an)\s+(?:single\s+)?${PEOPLE_ADJECTIVE}(?:person|worker|operator|employee)`
  + String.raw`|(${COUNT})(?:\s*(?:-|–|to|or)\s*(${COUNT}))?\s+${PEOPLE_ADJECTIVE}(?:people|persons?|workers?|staff|operators?|employees?))`
  + String.raw`(?![\p{L}\p{N}])(?=(?<tail>[^.;]*))`, "giu");
/** After the count: people near the work, passing by, or counted per time are not the people doing the job. */
const NOT_ON_THE_JOB = /\b(?:near|nearby|around|pass(?:es|ing)?|walk(?:s|ing)?|visit\w*|customers?|visitors?|shoppers?|guests?|per (?:hour|minute)|an? (?:hour|minute)|each (?:hour|minute))\b/i;
/** People counted per shift ("1 worker on each of 3 shifts") or beside a different need ("4 workers but need 0"). */
const PEOPLE_ASIDE = /\b(?:(?:on |for |in )?each of \d+ shifts?|(?:but|though|only)\s+(?:we\s+)?(?:need|want|require))\b/i;
const PEOPLE_BAND = (count: number) => count === 1 ? "1" : count <= 3 ? "2_3" : count <= 10 ? "4_10" : "over_10";

/** How many people do the job, in the people bands; null when the words do not count the people who do it plainly. */
export function peopleFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words) || /\d\s*\+/.test(words) || PEOPLE_ASIDE.test(words)) return null;
  const bands: Array<string | null> = [];
  for (const match of words.matchAll(PEOPLE)) {
    const before = words.slice(0, match.index);
    if (NOT_ON_THE_JOB.test(match.groups?.tail ?? "")) { bands.push(null); continue; }
    const one = match[1] === undefined;
    const figures = [match[1], match[2]].filter((item): item is string => item !== undefined)
      .map(item => /^\d/.test(item) ? Number(item) : COUNT_WORDS[item.toLowerCase()]);
    const count = one ? 1 : figures[0];
    const top = one ? 1 : figures[figures.length - 1];
    if (!Number.isInteger(count) || !Number.isInteger(top) || count < 1 || top < count) { bands.push(null); continue; }
    if (figures.length === 1 && !one) {
      // A bound says only so much: more than ten is the top band; the other bounds do not settle a band.
      if (MORE_THAN_BEFORE.test(before)) { bands.push(count >= 10 ? "over_10" : null); continue; }
      if (AT_LEAST_BEFORE.test(before)) { bands.push(count > 10 ? "over_10" : null); continue; }
      if (LESS_THAN_BEFORE.test(before) || /\b(?:up to|at most|maximum)\s*$/i.test(before)) { bands.push(null); continue; }
    }
    const [low, high] = [PEOPLE_BAND(count), PEOPLE_BAND(top)];
    bands.push(low === high ? low : null);
  }
  return bands.length && bands.every(band => band !== null && band === bands[0]) ? bands[0] : null;
}

const READERS: Readonly<Record<DescriptionFact, (words: string) => string | null>> = {
  weight: weightFromWords, size: sizeFromWords, rate: rateFromWords, hours: hoursFromWords, pickup: pickupFromWords,
  timing: timingFromWords, funding: fundingFromWords, decider: deciderFromWords, people: peopleFromWords,
};

/* -------------------------------------------------------------------------------------------- the brief's answer */

/** A clause ends at a sentence end, a semicolon or a line break, or at ", but" and the like. */
const CLAUSE_BOUNDARY = /[.!?]+(?=\s|$)|;|,\s*(?:but|however|though|yet)\b/giu;

/**
 * Whether the clause of the description around the quote says the fact as a maybe, a past, a question or a negation (the
 * readers judge the quote alone; "Cartons might be up to 60 lb" has the quote "up to 60 lb"). Every place the quote is in the
 * description is judged: one guarded clause is enough, because the words do not settle the fact.
 */
export function clauseGuards(fact: DescriptionFact, quote: string, description: string): boolean {
  const text = description.replace(/\r?\n/g, ";").replace(/\s+/g, " ").toLowerCase();
  const needle = oneLine(quote).toLowerCase();
  const boundaries = [...text.matchAll(CLAUSE_BOUNDARY)].map(match => ({ start: match.index!, end: match.index! + match[0].length, text: match[0] }));
  let found = false;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    if (cutsAWord(text[at - 1], text[at - 2], needle[0]) || cutsAWord(text[end], text[end + 1], needle[needle.length - 1])) continue;
    found = true;
    const from = boundaries.filter(item => item.end <= at).pop()?.end ?? 0;
    const stop = boundaries.find(item => item.start >= end);
    const clause = text.slice(from, stop ? stop.end : text.length).trim();
    const quoteAt = Math.max(0, at - from - (text.slice(from, stop ? stop.end : text.length).length - text.slice(from, stop ? stop.end : text.length).trimStart().length));
    const figures = fact === "weight" || fact === "size" || fact === "rate";
    let rest = clause;
    if (figures) {
      // A contrast that is the quote itself ("not 50 pounds") is no answer; one beside it ("40 pounds, not 50 pounds") is set aside.
      for (const match of clause.matchAll(NOT_A_FIGURE)) {
        const [lo, hi] = [match.index!, match.index! + match[0].length];
        if (lo < quoteAt + needle.length && hi > quoteAt) return true;
      }
      rest = clause.replace(NOT_A_FIGURE, m => " ".repeat(m.length));
    }
    if (NEGATED.test(rest) || unsure(rest, { extraHedge: fact === "funding" ? FUNDING_ENDED : undefined })) return true;
    if (fact === "weight") {
      // A total is not the heaviest item: the quote is, or sits next to, the words "total", "combined" or "in all".
      const before = clause.slice(0, quoteAt), after = clause.slice(quoteAt + needle.length);
      if (/\b(?:total|combined|altogether|overall|in all)\b[^,;.]{0,20}$/.test(before) || /^\s*(?:in total|total|combined|altogether|in all)\b/.test(after)) return true;
    }
    if (fact === "rate" && PLANNED_RATE.test(clause)) return true;
    if (fact === "people" && (PEOPLE_ASIDE.test(clause))) return true;
  }
  return !found;
}

/**
 * The facts kept from the brief's answer (`job_facts_read`: `{ fact, quote }` items): the first item for each fact only,
 * its words one line of at most 200 characters, in the description word for word, and a value read from those words by
 * the rules above. Everything else is left out, and the site is asked it.
 */
export function readDescriptionFacts(raw: unknown, description: string): DescriptionRead[] {
  if (!Array.isArray(raw) || !description.trim()) return [];
  const reads: DescriptionRead[] = [];
  const seen = new Set<DescriptionFact>();
  for (const item of raw.slice(0, DESCRIPTION_FACTS.length * 3)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { fact, quote } = item as Record<string, unknown>;
    if (!(DESCRIPTION_FACTS as readonly unknown[]).includes(fact) || seen.has(fact as DescriptionFact)) continue;
    seen.add(fact as DescriptionFact);
    if (typeof quote !== "string" || /[\r\n]/.test(quote)) continue;
    const words = oneLine(quote);
    if (words.length < 2 || words.length > DESCRIPTION_QUOTE_MAX || !quoteInDescription(words, description)) continue;
    const key = DESCRIPTION_FACT_KEY[fact as DescriptionFact];
    const code = READERS[fact as DescriptionFact](words);
    if (code && isJobFactCode(key, code) && !clauseGuards(fact as DescriptionFact, words, description)) reads.push({ key, code, quote: words });
  }
  return reads;
}

/** The answers on a job read from its description, with their words, in the catalog's order (for "We read"). */
export function descriptionReadsOf(facts: unknown): DescriptionRead[] {
  const clean = sanitizeJobFacts(facts);
  return DESCRIPTION_READ_KEYS.flatMap(key => {
    const quote = clean?.fromDescription?.[key];
    const code = clean?.[key];
    return quote && code ? [{ key, code: code as string, quote }] : [];
  });
}

const folded = (text: string) => oneLine(text).toLowerCase();

/**
 * The job's answers once a brief's reading of its description is added (`server/utils/jobBrief.ts`, in the transaction
 * that stores the brief), or null when nothing changes:
 *
 * - an answer read before is replaced by this reading of the same fact, or taken off once the description no longer holds
 *   its words (the site changed its description); one the site changed or removed is no longer marked, so it stays;
 * - a new reading fills a question only when the site has not answered it itself, in either of its ways (`sameFactKeys`),
 *   and not with the same words the site removed before.
 */
export function mergeDescriptionReads(facts: unknown, reads: readonly DescriptionRead[], description: string, nowIso: string,
  postedAtMs?: number): JobFacts | null {
  const clean = sanitizeJobFacts(facts);
  const values: Partial<Record<JobFactKey, string>> = {};
  if (clean) for (const [key, value] of Object.entries(clean)) if (key !== "custom" && key !== "fromDescription"
    && key !== "removedFromDescription" && key !== "updatedAtIso" && typeof value === "string") values[key as JobFactKey] = value;
  const from: Partial<Record<DescriptionReadKey, string>> = { ...(clean?.fromDescription ?? {}) };
  const removed: Partial<Record<DescriptionReadKey, string>> = { ...(clean?.removedFromDescription ?? {}) };
  let changed = false;
  for (const key of Object.keys(from) as DescriptionReadKey[]) {
    const now = reads.find(read => read.key === key);
    if (now) {
      if (values[key] !== now.code || from[key] !== now.quote) { values[key] = now.code; from[key] = now.quote; changed = true; }
    } else if (!quoteInDescription(from[key]!, description)) {
      delete values[key]; delete from[key]; changed = true;
    }
  }
  for (const read of reads) {
    if (from[read.key] !== undefined) continue;
    if (sameFactKeys(read.key).some(key => values[key] !== undefined)) continue;
    if (removed[read.key] !== undefined && folded(removed[read.key]!) === folded(read.quote)) continue;
    values[read.key] = read.code; from[read.key] = read.quote; changed = true;
  }
  if (!changed) return null;
  // "This year" still standing from before keeps its year. Newly read, it is the year the job was posted in when that has
  // passed: a brief can run days after the words were written.
  const nowYear = new Date(nowIso).getUTCFullYear();
  const timingYear = values.timing !== "this_year" ? undefined
    : (clean?.timing === "this_year" ? timingYearOf(clean, postedAtMs) : null)
      ?? Math.min(nowYear, postedAtMs === undefined ? nowYear : new Date(postedAtMs).getUTCFullYear());
  return { ...(values as Omit<JobFacts, "updatedAtIso">), ...(timingYear ? { timingYear } : {}), ...(clean?.custom ? { custom: clean.custom } : {}),
    ...(Object.keys(from).length ? { fromDescription: from } : {}), ...(Object.keys(removed).length ? { removedFromDescription: removed } : {}),
    updatedAtIso: nowIso };
}
