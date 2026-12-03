/**
 * Answers the site's own description already states (owner, 2026-12-02: "remove friction"; "Don't make things up").
 *
 * The job's brief, in the same one model call (`server/agents/tasks/job-brief.ts`), names for each of five facts the exact
 * words of the description that state it: the heaviest item, the size, how often, the hours (what deployment-offer
 * matching reads, `pilotOfferFit.ts`) and where the load is picked up. The model never gives a value. Plain code here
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
 *   it is put on.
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
export const DESCRIPTION_FACTS = ["weight", "size", "rate", "hours", "pickup"] as const;
export type DescriptionFact = (typeof DESCRIPTION_FACTS)[number];
/** The catalog question each fact is stored as the answer to. */
export const DESCRIPTION_FACT_KEY: Readonly<Record<DescriptionFact, DescriptionReadKey>> = {
  weight: "maxLoadedWeightKg", size: "size", rate: "perHour", hours: "hours", pickup: "pickupHandoff",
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

/* --------------------------------------------------------------------------------------------------------- weight */

const WEIGHT = new RegExp(String.raw`(${NUMBER})(?:\s*(?:-|–|to|or|and)\s*(${NUMBER}))?\s*-?\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)(?![\p{L}\p{N}])`, "giu");

/** The heaviest item, as the site would type it: the larger figure of the words, in their own unit; null when not plain. */
export function weightFromWords(words: string): string | null {
  if (NOT_PLAIN.test(words) || /\d\s*\+/.test(words)) return null;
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
export function sizeFromWords(words: string): string | null {
  if (NOT_PLAIN.test(words)) return null;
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
  if (NEGATED.test(words)) return null;
  const found = HOURS.filter(([pattern]) => pattern.test(words)).map(([, code]) => code);
  return found.length === 1 ? found[0] : null;
}

/* --------------------------------------------------------------------------------------------------------- pickup */

const TAKEN_FROM = new Set(["from", "off"]);
const PREPOSITIONS = new Set(["from", "off", "onto", "into", "to", "on", "at", "in", "toward", "towards", "inside", "beside", "next"]);

/** Where the load is taken from: a conveyor, or a cart or mobile robot, after "from" or "off"; null otherwise. */
export function pickupFromWords(words: string): string | null {
  if (NEGATED.test(words)) return null;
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

const READERS: Readonly<Record<DescriptionFact, (words: string) => string | null>> = {
  weight: weightFromWords, size: sizeFromWords, rate: rateFromWords, hours: hoursFromWords, pickup: pickupFromWords,
};

/* -------------------------------------------------------------------------------------------- the brief's answer */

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
    if (code && isJobFactCode(key, code)) reads.push({ key, code, quote: words });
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
