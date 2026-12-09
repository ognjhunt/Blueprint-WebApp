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
 *   of something else (cartons, robots, shifts), a bound, a rate or people who are only nearby;
 * - power, network and conditions (spec 2026-12-09, "AI speed-ups" A): exactly one of the fact's phrase lists in the words
 *   (higher voltage wins over an ordinary outlet said beside it). Plain "Wi-Fi", plain "no Wi-Fi", "hot", "frozen", and
 *   "cooler", "walk-in", "outdoor" or "dusty" said of a thing are in no list. A fact's own negative phrases ("no outlet near", "no network") are its value, not a negation
 *   (`OWN_NEGATIONS`); a site fact said as wanted, needed, still to come, somewhere else, removed or blocked is not read;
 *   a phrase said of a thing or of another place ("freezer aisle", "next to the freezer", "240 V welders") counts for
 *   nothing; and a reading is kept only when the whole description mentions no other code of that fact
 *   (`siteFactAgrees`). Floor space is never read.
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
  DESCRIPTION_QUOTE_MAX, DESCRIPTION_READ_KEYS, KG_PER_LB, isJobFactCode, sameFactKeys, sanitizeJobFacts, type DescriptionReadKey, type JobFactKey,
  type JobFacts,
} from "./jobFacts";

/** The facts the brief may read from the description, by the names its answer uses. */
export const DESCRIPTION_FACTS = ["weight", "size", "rate", "hours", "pickup", "timing", "funding", "decider", "people",
  "power", "network", "conditions"] as const;
export type DescriptionFact = (typeof DESCRIPTION_FACTS)[number];
/** The catalog question each fact is stored as the answer to. */
export const DESCRIPTION_FACT_KEY: Readonly<Record<DescriptionFact, DescriptionReadKey>> = {
  weight: "maxLoadedWeightKg", size: "size", rate: "perHour", hours: "hours", pickup: "pickupHandoff",
  timing: "timing", funding: "funding", decider: "deciderRole", people: "peopleOnJob",
  power: "power", network: "network", conditions: "conditions",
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
  const words = allWords.replace(NOT_A_FIGURE, m => " ".repeat(m.length));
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

const RATE = new RegExp(String.raw`(${NUMBER})(?:\s*(?:-|–|to)\s*(${NUMBER}))?\s*((?:[\p{L}'’-]+\s+){0,3}?)(?:an?|per|each|every|\/)\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?|shifts?|days?|nights?)(?![\p{L}\p{N}])`, "giu");
const EVERY = new RegExp(String.raw`\bevery\s+(${NUMBER})\s*(seconds?|secs?|minutes?|mins?)(?![\p{L}\p{N}])`, "giu");
/** Words between a count and its time that make it no count of the job ("8 hours a day", "30 lb an hour"). */
const NOT_A_COUNT = /\b(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|shifts?|days?|nights?|weeks?|lbs?|pounds?|kgs?|kilos?|cm|mm|in|inch(?:es)?|ft|feet|metres?|meters?)\b/i;

/** Per hour, from a count per this time: a shift or a day is read as anything from one hour to 24 hours long. */
function perHour(unit: string): { low: number; high: number } {
  if (/^h/i.test(unit)) return { low: 1, high: 1 };
  if (/^m/i.test(unit)) return { low: 60, high: 60 };
  if (/^s(?:ec)/i.test(unit)) return { low: 3600, high: 3600 };
  return { low: 1 / 24, high: 1 };
}
const RATE_BAND = (low: number, high: number) => high < 60 ? "under_60" : low >= 60 && high <= 300 ? "60_300" : low > 300 ? "over_300" : null;

/** The times-an-hour band the words settle, whatever the length of a shift or a day; null when they do not. */
export function rateFromWords(words: string): string | null {
  if (unsure(words, { figures: true }) || negatedIn(words, true)) return null;
  const bands: Array<string | null> = [];
  for (const match of words.matchAll(RATE)) {
    if (NOT_A_COUNT.test(match[3] ?? "")) continue;
    const per = perHour(match[4]);
    const [first, second] = [numberOf(match[1]), match[2] ? numberOf(match[2]) : null];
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
    const times = (/^s/i.test(match[2]) ? 3600 : 60) / each;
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

/** One shift, two shifts or around the clock, said plainly; null for anything else or more than one of them. */
export function hoursFromWords(words: string): string | null {
  if (NEGATED.test(words) || unsure(words)) return null;
  const found = HOURS.filter(([pattern]) => pattern.test(words)).map(([, code]) => code);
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

const COUNT_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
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

/* ------------------------------------------------------------------------ three of the four about the space */

/**
 * One phrase of a site fact's table, case and spacing ignored, never part of a longer word or number: a space in it is any
 * run of spaces, a hyphen may have spaces around it, and "Wi-Fi" is also written "WiFi" or "wifi".
 */
const sitePhrase = (words: string) => words.trim().split(/\s+/).map(word => word.split("-").map(part => part === "WIFI" ? String.raw`wi\s*-?\s*fi`
  : part).join(String.raw`\s*-\s*`)).join(String.raw`\s+`);
const anyOf = (...phrases: string[]) => String.raw`(?<![\p{L}\p{N}])(?:${phrases.map(sitePhrase).join("|")})(?![\p{L}\p{N}])`;
const site = (source: string, flags = "iu") => new RegExp(source, flags);
/** Both somewhere in the words, in either order. */
const together = (first: string, second: string) => site(String.raw`^(?=.*${first})(?=.*${second})`);
/** Not directly followed by one of these words. */
const notBefore = (...words: string[]) => String.raw`(?!\s+(?:${words.join("|")})(?![\p{L}\p{N}]))`;

/**
 * Each table has two forms. The first reads the quoted words: a phrase counts only where it says the site fact itself.
 * The second, `…_MENTIONS`, finds the table's phrases anywhere in the whole description, wherever and however they are
 * said (negated, hedged, about a thing): a reading is kept only when the description mentions no other code of that fact
 * (`siteFactAgrees`). Both only ever read less.
 */

/** A figure of volts: "120 V", "120V", "120 volts", "120 volt", "120-volt". */
const VOLTS_SAID = (figures: string) => String.raw`(?<![\p{L}\p{N}.,])(?:${figures})(?:\s*v|(?:\s+|\s*-\s*)volts?)(?![\p{L}\p{N}])`;
/** A volt figure that names a product ("240 V welders", "120 V extension cords") says nothing of the site's power. */
const VOLT_PRODUCTS = ["welders?", "tools?", "battery", "batteries", "cords?", "cables?", "chargers?", "motors?", "drills?", "lights?", "bulbs?",
  "appliances?", "extension"];
const VOLTS = (figures: string) => VOLTS_SAID(figures) + notBefore(...VOLT_PRODUCTS);
const LOW_VOLTS = "110|115|120", HIGH_VOLTS = "208|220|230|240|277|400|480";
const OUTLET_KINDS = ["standard", "regular", "ordinary", "normal", "wall", "household"].flatMap(kind => [`${kind} outlet`, `${kind} outlets`]);
const PHASES = ["three-phase", "3-phase", "three phase", "3 phase"];
/** "outlet covers" are a thing, not an outlet. */
const NOT_COVERS = notBefore("covers?");
const NEAR_WORD = anyOf("near", "nearby", "close", "at", "by");
/**
 * No power near the work: "no power" or "no electricity" with a near-word as the very next word ("no power tools near the
 * line" is about tools), or "no outlet(s)" or "no power outlet(s)" with one anywhere after it in the words.
 */
const NONE_NEAR = String.raw`(?:${anyOf("no power", "no electricity")}(?=\s+${NEAR_WORD})`
  + String.raw`|${anyOf("no outlet", "no outlets", "no power outlet", "no power outlets")}${NOT_COVERS}(?=.*${NEAR_WORD}))`;
const POWER: ReadonlyArray<[RegExp, string]> = [
  [site(VOLTS(LOW_VOLTS)), "wall_outlet"],
  [site(anyOf(...OUTLET_KINDS) + NOT_COVERS), "wall_outlet"],
  [site(VOLTS(HIGH_VOLTS)), "higher_voltage"],
  [site(anyOf(...PHASES)), "higher_voltage"],
  [site(NONE_NEAR), "none_near"],
];
const POWER_MENTIONS: ReadonlyArray<[RegExp, string]> = [
  [site(VOLTS_SAID(LOW_VOLTS)), "wall_outlet"],
  [site(anyOf(...OUTLET_KINDS)), "wall_outlet"],
  [site(VOLTS_SAID(HIGH_VOLTS)), "higher_voltage"],
  [site(anyOf(...PHASES)), "higher_voltage"],
  [site(anyOf("no outlet", "no outlets", "no power", "no electricity")), "none_near"],
];

/**
 * "No network" and the like count only before the end of the clause, punctuation or a place or joining word: "no network
 * there" is no network, "no network issues" is not.
 */
const SAID_ALONE = String.raw`(?=\s*$|\s*[^\p{L}\p{N}\s]|\s+(?:at|in|on|near|by|there|here|anywhere|or|and|only)(?![\p{L}\p{N}]))`;
const NO_WIFI_ANY = anyOf("no WIFI");
const NO_WIFI = NO_WIFI_ANY + SAID_ALONE;
/** Wi-Fi and Ethernet both said absent in one phrase: no network at all, never "wired only". */
const NO_WIFI_OR_ETHERNET_ANY = anyOf("no WIFI or ethernet", "no ethernet or WIFI");
const NO_WIFI_OR_ETHERNET = NO_WIFI_OR_ETHERNET_ANY + SAID_ALONE;
/** Wired or Ethernet said as there: not after "no" ("no Ethernet") nor after "no Wi-Fi or" ("no Wi-Fi or Ethernet"). */
const WIRED = String.raw`(?<!(?<![\p{L}\p{N}])no\s+(?:wi\s*-?\s*fi\s+(?:or|and|nor)\s+)?)${anyOf("wired", "ethernet")}`;
const NO_WIRED_ANY = anyOf("no wired", "no ethernet");
const NO_WIRED = NO_WIRED_ANY + SAID_ALONE;
const NO_NETWORK_ANY = anyOf("no network", "no internet", "no connectivity");
const NO_NETWORK = NO_NETWORK_ANY + SAID_ALONE;
const OPEN_WIFI = anyOf("guest WIFI", "open WIFI", "public WIFI", "visitor WIFI", "guest network", "visitor network");
const IT_APPROVES = anyOf("IT-managed", "IT must approve", "IT approval", "device approval");
/** "corporate" and "secured" say IT-approved Wi-Fi only right before it ("corporate Wi-Fi"), never of an office or a cage. */
const IT_WIFI = anyOf("corporate WIFI", "secured WIFI");
const IT_NETWORK = anyOf("corporate network", "secured network");
const WIRED_ONLY = anyOf("wired only", "only wired", "ethernet only", "only ethernet");
const NETWORK: ReadonlyArray<[RegExp, string]> = [
  [site(OPEN_WIFI), "wifi_open"],
  [together(anyOf("WIFI"), IT_APPROVES), "wifi_it"],
  [site(IT_WIFI), "wifi_it"],
  [together(anyOf("WIFI"), IT_NETWORK), "wifi_it"],
  [site(WIRED_ONLY), "wired_only"],
  [together(NO_WIFI, WIRED), "wired_only"],
  [site(NO_NETWORK), "none"],
  [site(NO_WIFI_OR_ETHERNET), "none"],
  [together(NO_WIFI, NO_WIRED), "none"],
];
const NETWORK_MENTIONS: ReadonlyArray<[RegExp, string]> = [
  [site(OPEN_WIFI), "wifi_open"],
  [site(`${IT_APPROVES}|${IT_WIFI}|${IT_NETWORK}`), "wifi_it"],
  [site(WIRED_ONLY), "wired_only"],
  [together(NO_WIFI_ANY, WIRED), "wired_only"],
  [site(NO_NETWORK_ANY), "none"],
  [site(NO_WIFI_OR_ETHERNET_ANY), "none"],
  [together(NO_WIFI_ANY, NO_WIRED_ANY), "none"],
];

const PLACE_WORDS = ["room", "area", "warehouse", "dock", "space"];
/**
 * A cold place named to say where something else is ("next to the freezer", "out of the blast freezer") or what a thing
 * is ("the freezer aisle", "cold storage boxes", "freezer-safe"): not the work area.
 */
const COLD_BESIDE = String.raw`(?<!(?<![\p{L}\p{N}])(?:next\s+to|beside|near|by|from|out\s+of|outside|behind|past)\s+`
  + String.raw`(?:(?:the|a|an|our|their|its|this|that|your)\s+)?(?:[\p{L}-]+\s+)?)`;
const COLD_THING = notBefore("section", "aisle", "tunnel", "door", "doors", "company")
  + String.raw`(?!\s+(?:boxes|bins|totes)(?![\p{L}\p{N}])${notBefore(...PLACE_WORDS)})` + String.raw`(?!\s*-\s*\p{L})`;
/** "freezer" naming a thing ("freezer bags", "freezer meals", "freezer pops") is no room. */
const FREEZER_THINGS = ["bag", "bags", "pack", "packs", "paper", "tape", "label", "labels", "box", "boxes", "meal", "meals", "food", "foods",
  "pops", "pop", "burn", "wrap"];
const FREEZERS = ["freezer", "freezers"];
const COLD_ROOMS = ["cold room", "cold rooms", "cold storage", "walk-in cooler", "walk-in coolers", "walk-in fridge", "walk-in refrigerator"];
const CHILLED_PLACES = ["refrigerated", "chilled"].flatMap(kind => PLACE_WORDS.map(place => `${kind} ${place}`));
const WET = ["wash-down", "washdown", "wash down", "washed down", "hosed", "wet area"];
const WET_FLOORS = ["wet floor", "wet floors"];
const OUTDOOR_PLACES = ["yard", "dock", "lot", "area", "space", "site", "storage", "loading", "platform", "pad", "deck"];
const DUSTY_PLACES = ["area", "floor", "room", "warehouse", "yard", "shop", "environment", "conditions", "air"];
const OUTSIDE = ["outdoors", "in the yard", ...OUTDOOR_PLACES.map(place => `outdoor ${place}`), ...DUSTY_PLACES.map(place => `dusty ${place}`),
  ...["is", "are", "gets", "get"].map(verb => `${verb} dusty`)];
const OPEN_AIR = ["open-air", "open air"];
const CLIMATE_PLACES = ["room", "warehouse", "area", "space", "building", "facility", "storage"];
const ORDINARY = ["air-conditioned", "air conditioned", "room temperature", "ambient temperature", "ambient warehouse", "ambient room",
  "ambient storage"];
const CONDITIONS: ReadonlyArray<[RegExp, string]> = [
  [site(COLD_BESIDE + anyOf(...FREEZERS) + notBefore(...FREEZER_THINGS) + COLD_THING), "cold"],
  [site(COLD_BESIDE + anyOf(...COLD_ROOMS) + COLD_THING), "cold"],
  [site(anyOf(...CHILLED_PLACES)), "cold"],
  [site(anyOf(...WET)), "wet"],
  [site(anyOf(...WET_FLOORS) + notBefore("signs?")), "wet"],
  [site(anyOf(...OUTSIDE)), "hot_dusty_outdoor"],
  [site(anyOf(...OPEN_AIR) + notBefore("markets?")), "hot_dusty_outdoor"],
  [site(anyOf(...CLIMATE_PLACES.map(place => `climate-controlled ${place}`), ...ORDINARY)), "ordinary"],
];
/** Also a hint of cold the table does not read ("cooler", "walk-in"): anywhere in the description, only cold may be read. */
const CONDITIONS_MENTIONS: ReadonlyArray<[RegExp, string]> = [
  [site(anyOf(...FREEZERS, ...COLD_ROOMS, ...CHILLED_PLACES, "cooler", "coolers", "walk-in", "walk-ins")), "cold"],
  [site(anyOf(...WET, ...WET_FLOORS)), "wet"],
  [site(anyOf(...OUTSIDE, ...OPEN_AIR)), "hot_dusty_outdoor"],
  [site(anyOf("climate-controlled", ...ORDINARY)), "ordinary"],
];

/**
 * The negative phrases that are themselves a value of a fact: "no outlet near the table" (`none_near`), "no Wi-Fi, only
 * wired" (`wired_only`), "no network" or "no Wi-Fi or Ethernet" (`none`). Set aside before the words or the clause are
 * tested for a negation, and only these: every other negation, hedge, past or question still blocks. The other facts have none.
 */
export const OWN_NEGATIONS: Partial<Record<DescriptionFact, RegExp>> = {
  power: site(NONE_NEAR, "giu"),
  network: site([NO_WIFI_OR_ETHERNET, NO_NETWORK, NO_WIRED,
    String.raw`${NO_WIFI}(?=.*${anyOf("wired", "ethernet")})`, String.raw`(?<=${anyOf("wired", "ethernet")}.*)${NO_WIFI}`].join("|"), "giu"),
};

/**
 * A site fact said as not there today: still to come ("IT will put it on the Wi-Fi once security approves"), wanted or
 * needed ("the robot needs 240 V", "we'd like guest Wi-Fi"), somewhere else ("next door", "only in the lobby"), or none,
 * removed, blocked or disabled. Not read.
 */
const NOT_THERE_YET = new RegExp([
  String.raw`\b(?:once|until|will|going to|plan(?:s|ned|ning)? to|soon|next (?:year|month|week|quarter))\b|['’]ll\b`,
  String.raw`\b(?:needs?|needed|requires?|required|wants?|wanted|would like|should|would|must have|has to be|have to be|to be run|to be added|to be installed)\b|['’]d like\b`,
  String.raw`\b(?:next door|elsewhere|in the other building|across the street|across the yard|only in the lobby|only in the office)\b`,
  String.raw`\b(?:none|being removed|removed|blocked|disabled)\b`,
].join("|"), "i");
const SITE_FACTS: ReadonlySet<DescriptionFact> = new Set(["power", "network", "conditions"]);

/** Whether the words say a site fact as a maybe, a past, a question, a negation or not there today, its own negations aside. */
function siteFactUnsure(fact: DescriptionFact, words: string): boolean {
  const own = OWN_NEGATIONS[fact];
  const rest = own ? words.replace(own, m => " ".repeat(m.length)) : words;
  return NEGATED.test(rest) || unsure(rest, { extraHedge: NOT_THERE_YET });
}

/** The codes a table gives the words; for power, higher voltage wins over an ordinary outlet said beside it. */
function siteCodes(fact: DescriptionFact, words: string, mentions: boolean): Set<string> {
  const table = fact === "power" ? (mentions ? POWER_MENTIONS : POWER) : fact === "network" ? (mentions ? NETWORK_MENTIONS : NETWORK)
    : mentions ? CONDITIONS_MENTIONS : CONDITIONS;
  const found = new Set(table.filter(([pattern]) => pattern.test(words)).map(([, code]) => code));
  if (fact === "power" && found.has("higher_voltage")) found.delete("wall_outlet");
  return found;
}
const onlySiteCode = (fact: DescriptionFact, words: string) => {
  const found = siteCodes(fact, words, false);
  return found.size === 1 ? [...found][0] : null;
};

/**
 * Whether the whole description agrees with a site fact read from its quote: it mentions no other code of that fact
 * anywhere (another clause, another sentence), and an outdoor reading has no "inside", "indoor" or "indoors" in the
 * sentence it is in ("The dock is outdoors but the robot works inside").
 */
function siteFactAgrees(fact: DescriptionFact, code: string, quote: string, description: string): boolean {
  const mentioned = siteCodes(fact, oneLine(description), true);
  if ([...mentioned].some(other => other !== code)) return false;
  if (code === "hot_dusty_outdoor") {
    const sentences = description.split(/[.!?]+(?=\s|$)|\r?\n/).filter(sentence => quoteInDescription(quote, sentence));
    if ((sentences.length ? sentences : [description]).some(sentence => /\b(?:inside|indoors?)\b/i.test(sentence))) return false;
  }
  return true;
}

/** The power near the work: higher voltage wins over an ordinary outlet said beside it; null for anything else or two answers. */
export function powerFromWords(words: string): string | null {
  if (siteFactUnsure("power", words)) return null;
  return onlySiteCode("power", words);
}

/** The network a robot can get on: open Wi-Fi, IT-approved Wi-Fi, wired only or none; null for plain "Wi-Fi" or "no Wi-Fi". */
export function networkFromWords(words: string): string | null {
  if (siteFactUnsure("network", words)) return null;
  return onlySiteCode("network", words);
}

/** What it is like where the work is: cold, wet, hot, dusty or outdoors, or an ordinary room; null for "hot" or "frozen". */
export function conditionsFromWords(words: string): string | null {
  if (siteFactUnsure("conditions", words)) return null;
  return onlySiteCode("conditions", words);
}

const READERS: Readonly<Record<DescriptionFact, (words: string) => string | null>> = {
  weight: weightFromWords, size: sizeFromWords, rate: rateFromWords, hours: hoursFromWords, pickup: pickupFromWords,
  timing: timingFromWords, funding: fundingFromWords, decider: deciderFromWords, people: peopleFromWords,
  power: powerFromWords, network: networkFromWords, conditions: conditionsFromWords,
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
    const own = OWN_NEGATIONS[fact];
    if (own) {
      // A fact's own negation ("no outlet near the table") is its value, not a negation: set aside, but only within the
      // quote. One beside it ("120 V outlets and no power at the dock") still says something else, so it still blocks.
      for (const match of clause.matchAll(own)) {
        const [lo, hi] = [match.index!, match.index! + match[0].length];
        if (lo >= quoteAt && hi <= quoteAt + needle.length) rest = rest.slice(0, lo) + " ".repeat(hi - lo) + rest.slice(hi);
      }
    }
    const extraHedge = fact === "funding" ? FUNDING_ENDED : SITE_FACTS.has(fact) ? NOT_THERE_YET : undefined;
    if (NEGATED.test(rest) || unsure(rest, { extraHedge })) return true;
    if (fact === "weight") {
      // A total is not the heaviest item: the quote is, or sits next to, the words "total", "combined" or "in all".
      const before = clause.slice(0, quoteAt), after = clause.slice(quoteAt + needle.length);
      if (/\b(?:total|combined|altogether|overall|in all)\b[^,;.]{0,20}$/.test(before) || /^\s*(?:in total|total|combined|altogether|in all)\b/.test(after)) return true;
    }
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
    if (!code || !isJobFactCode(key, code) || clauseGuards(fact as DescriptionFact, words, description)) continue;
    // A site fact is kept only when the whole description agrees with it (fix round 1, 2026-12-09).
    if (SITE_FACTS.has(fact as DescriptionFact) && !siteFactAgrees(fact as DescriptionFact, code, words, description)) continue;
    reads.push({ key, code, quote: words });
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
export function mergeDescriptionReads(facts: unknown, reads: readonly DescriptionRead[], description: string, nowIso: string): JobFacts | null {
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
  return { ...(values as Omit<JobFacts, "updatedAtIso">), ...(clean?.custom ? { custom: clean.custom } : {}),
    ...(Object.keys(from).length ? { fromDescription: from } : {}), ...(Object.keys(removed).length ? { removedFromDescription: removed } : {}),
    updatedAtIso: nowIso };
}
