/**
 * The estimate's numbers read from the job's own words (owner, 2026-12-16: "Add all four"): someone who writes "2 people
 * pack about 200 orders an hour, 80 hours a week" sees 2, 200 and 80 in the boxes instead of the example.
 *
 * Fixed word rules, run in the browser; no model, nothing sent anywhere. Three numbers only: people on the job, hours a
 * week and the pace (times an hour). Never the pay, and nothing that reads as money ("$18 an hour", "18 dollars an
 * hour", "pay is 18 an hour") is ever a pace. Only what is unambiguous is read: a box with two different values, a
 * range ("150 to 200 orders an hour") or a bound ("up to 200 an hour") reads nothing, and a number outside
 * `JOB_NUMBER_BOUNDS` is not read. Day forms ("200 orders a day", "8 hours a day", "24/7", "two shifts") read nothing.
 * A bare number an hour with nothing named ("18 an hour", "25/hr") is as likely pay as pace, so it is read only above
 * `BARE_PACE_MIN`. A money word or a currency name is never the thing counted ("18 gross per hour", "18 euros an
 * hour"), nor is a word under three letters ("18 p/h"), and a pay word just before the number ("we pay about 18 widgets
 * an hour") reads nothing. A spelled number is read only whole: the tail of a compound ("twenty-five workers", "a
 * hundred and five") reads nothing, and a range with a spelled end ("two to three workers", "three to 5 workers") is a
 * range like any other.
 *
 * This file loads on /post: no lookbehind in any pattern (`noLookbehindOnFirstLoad.guard.test.ts`). The text before a
 * number is read by slicing it and testing the slice's end.
 */
import { JOB_NUMBER_BOUNDS, type JobNumbers } from "./jobNumbers";

type Box = keyof JobNumbers;
export type NumbersFromWords = JobNumbers;

/** A number as written: "1,200", "200", "2.5". */
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
/** Spelled numbers, for people only ("three workers", "one person", "a team of four"). */
const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};
const WORD_NUMBER = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/g;
/** A tens or scale word just before a spelled number, making it a compound's tail: "twenty-five", "a hundred and five". */
const COMPOUND_BEFORE = /\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:\s*-\s*|\s+)(?:and\s+)?$/;

/** A character directly before a number that makes it part of something else: "$18", "x2", "24/7", "1.5", "a,4". */
const JOINED_BEFORE = /[\w$€£.,/]$/;
/** A range ending at this number: "150 to 200", "150-200", "between 150 and 200", "two to three", "three to 5". */
const RANGE_BEFORE = /(?:(?:\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand))\s*(?:-|–|—|to|or)\s*|between\s+\S+\s+and\s+)$/;
/** A bound: "up to 200", "more than 3", "at least 2". */
const BOUND_BEFORE = /\b(?:up\s+to|at\s+most|at\s+least|more\s+than|less\s+than|fewer\s+than|over|under|max(?:imum)?(?:\s+of)?|min(?:imum)?(?:\s+of)?)\s+(?:about\s+|around\s+|roughly\s+)?$/;
/** Money or pay just before a number with no thing named: "pay is 18 an hour", "wage of 18 an hour". */
const PAY_BEFORE = /(?:pay|paid|pays|wage|wages|earn|earns|salary|cost|costs|rate|usd|dollars?|bucks)\b[^.;\n]{0,24}$/;
/** A pay word shortly before a number with a thing named: "we pay about 18 widgets an hour" (no digit between). */
const PAY_JUST_BEFORE = /\b(?:pay|paid|pays|paying|wages?|earn|earns|earning|earned|salary|salaries)\b[^\d.;\n]{0,12}$/;
/** A range starting at this number: "150 to 200 …" ("150-200" too). */
const RANGE_AFTER = /^\s*(?:-|–|—|to|or)\s*\d/;
/** A number directly followed by something that makes it not a count: "24/7", "50%", "24 x 16". */
const JOINED_AFTER = /^(?:\/\d|%|\s*x\s*\d)/;

/** Words that are never the thing counted in a pace. */
const NOT_A_THING = new Set([
  "dollar", "dollars", "buck", "bucks", "usd", "cent", "cents", "hour", "hours", "hr", "hrs", "minute", "minutes", "min", "mins",
  "second", "seconds", "sec", "secs", "day", "days", "week", "weeks", "shift", "shifts", "month", "months", "year", "years",
  "person", "people", "worker", "workers", "staff", "employee", "employees", "lb", "lbs", "pound", "pounds", "kg", "kilos",
  "oz", "ft", "feet", "foot", "in", "inch", "inches", "cm", "mm", "m", "meters", "percent", "times", "a", "an", "per", "each",
  "gross", "net", "flat", "base", "pretax", "total", "cash", "wage", "wages", "pay", "salary", "tips", "bonus", "overtime", "plus",
  "starting", "hourly", "euro", "euros", "eur", "gbp", "quid", "cad", "aud", "peso", "pesos", "rupee", "rupees", "yen", "yuan",
  "pence",
]);
/** A bare number an hour with nothing named is read as a pace only above this: no hourly pay for these jobs is above 100. */
const BARE_PACE_MIN = 100;
/** Whether "N an hour" with no thing named may be pay. Posted words leave such a number out (`jobMoney.ts`). */
export const bareNumberMayBePay = (value: number, written: string) => value <= BARE_PACE_MIN || /\.\d\d$/.test(written);

/** "N [thing [thing]] an hour" / "per hour" / "/hour", "/hr", "/h"; the same "a minute". Group 1: the thing; 2: hour or minute. */
const PACE_AFTER = /^\s*(?:([a-z]+(?:\s+[a-z]+)?)\s*)?(?:\/\s*(hour|hr|h|minute|min)\b|\s(?:an?|per)\s+(hour|hr|minute|min)\b)/;
/** After "N an hour" with no thing named: words that make it pay. */
const PAY_AFTER = /^[^.;\n]{0,16}\b(?:pay|paid|wages?|dollars?|salary)\b/;
/** "N hours a week", "N hrs/week", "N hours per week", "N hours weekly", "a N-hour week". */
const WEEK_HOURS_AFTER = /^(?:\s*(?:hours?|hrs?|h)\s*(?:\/\s*(?:week|wk)\b|\s(?:an?|per|each|every)\s+(?:week|wk)\b|\sweekly\b)|-hours?\s+(?:work\s*)?week\b)/;
/** "N people", "N workers" …, and "a 3-person team". */
const PEOPLE_AFTER = /^(?:\s+(?:people|persons?|workers?|staff|employees?|operators?|packers?|pickers?|associates?|team\s+members?|folders?|sorters?|cleaners?|loaders?|unloaders?|temps?)\b|-(?:person|people|worker|man)\b)/;
/** "a team of 4", "a crew of four". */
const TEAM_OF_BEFORE = /\b(?:team|crew|group)\s+of\s+$/;

/** One of the people doing the job, as the thing a figure is said for. */
const ONE_WORKER = "(?:person|worker|packer|picker|sorter|folder|cleaner|loader|unloader|operator|employee|associate|temp|head)";
/** Before a figure, in its sentence: "each worker packs", "4 workers each pack", "per person, about". */
const PER_WORKER_BEFORE = new RegExp(String.raw`(?:\b(?:each|every)\s+(?:of\s+(?:us|them)\b|(?:of\s+(?:our|the)\s+)?(?:(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s+)?(?:\w+\s+)?${ONE_WORKER}s?\b)`
  + String.raw`|\b(?:${ONE_WORKER}s|people|staff|they|we)\s+each\b|\b(?:per|for\s+each)\s+${ONE_WORKER}\b)[^.;!?\n]*$`, "i");
/** Right after a pace: "an hour each", "an hour apiece", "per person", "for each worker", "an hour a person". */
const PER_WORKER_AFTER = new RegExp(String.raw`^\s*(?:,?\s*(?:each|apiece)(?=\s*(?:$|[.,;:!?)\n]|and\b|so\b))`
  + String.raw`|,?\s*(?:per|for\s+(?:each|every))\s+${ONE_WORKER}\b|(?:a|an|each|every)\s+${ONE_WORKER}(?=\s*(?:$|[.,;:!?)\n])))`, "i");

/** Whether a figure is said for each worker, not for the team: the words before it, and those after its time. */
export function saidPerWorker(before: string, after: string): boolean {
  return PER_WORKER_BEFORE.test(before) || PER_WORKER_AFTER.test(after);
}

interface Reading { values: Map<Box, Set<number>>; unclear: Set<Box> }

const toNumber = (text: string) => Number(text.replace(/,/g, ""));
const inBounds = (box: Box, value: number) => Number.isFinite(value) && value >= JOB_NUMBER_BOUNDS[box].min && value <= JOB_NUMBER_BOUNDS[box].max
  && (box === "people" ? Number.isInteger(value) : box === "weekHours" ? Number.isInteger(value * 2) : true);

function note(reading: Reading, box: Box, value: number, unclear: boolean) {
  if (unclear) { reading.unclear.add(box); return; }
  // A number out of bounds is not read; it leaves the box as it is.
  if (!inBounds(box, value)) return;
  const set = reading.values.get(box) ?? new Set<number>();
  set.add(Math.round(value * 1000) / 1000);
  reading.values.set(box, set);
}

/** Notes the box a written number belongs to, from the words around it; nothing when it belongs to none. */
function readDigits(segment: string, start: number, end: number, reading: Reading) {
  const before = segment.slice(Math.max(0, start - 40), start);
  const after = segment.slice(end, end + 60);
  const isRange = RANGE_BEFORE.test(before) || RANGE_AFTER.test(after);
  if (!isRange && JOINED_BEFORE.test(before)) return;
  if (!isRange && before.endsWith("-")) return;
  if (JOINED_AFTER.test(after)) return;
  const value = toNumber(segment.slice(start, end));
  const unclear = isRange || BOUND_BEFORE.test(before);
  // The first number of a range has no word after it ("150 to 200 orders"): its second number marks the box unclear.
  if (RANGE_AFTER.test(after)) return;
  if (WEEK_HOURS_AFTER.test(after)) { note(reading, "weekHours", value, unclear); return; }
  if (PEOPLE_AFTER.test(after) || TEAM_OF_BEFORE.test(before)) { note(reading, "people", value, unclear); return; }
  const pace = PACE_AFTER.exec(after);
  if (!pace) return;
  const thing = pace[1]?.trim() ?? "";
  if (thing) {
    // A money word or a word under three letters is not a thing counted ("18 gross per hour", "18 p/h"), nor is one
    // just after a pay word ("we pay about 18 widgets an hour").
    if (thing.split(/\s+/).some(word => word.length < 3 || NOT_A_THING.has(word)) || PAY_JUST_BEFORE.test(before)) return;
  } else {
    // No thing named ("300 an hour"): never pay. Not after pay words, not before them, not a sum with cents, and not a
    // small number ("18 an hour"), which is as likely pay as pace.
    if (PAY_BEFORE.test(before) || PAY_AFTER.test(after.slice(pace[0].length))) return;
    if (bareNumberMayBePay(value, segment.slice(start, end))) return;
  }
  const unit = pace[2] ?? pace[3];
  // The box is the team's pace, and one worker's is not multiplied by the crew: shifts differ, so that is a guess.
  const perWorker = saidPerWorker(segment.slice(0, start), segment.slice(end + pace[0].length));
  note(reading, "perHour", unit === "minute" || unit === "min" ? value * 60 : value, unclear || perWorker);
}

function readWords(segment: string, start: number, end: number, word: string, reading: Reading) {
  const before = segment.slice(Math.max(0, start - 40), start);
  const after = segment.slice(end, end + 40);
  if (!(PEOPLE_AFTER.test(after) || TEAM_OF_BEFORE.test(before))) return;
  // The tail of a compound is not a count of its own: "twenty-five workers" is not 5.
  if (COMPOUND_BEFORE.test(before)) return;
  note(reading, "people", WORD_NUMBERS[word], BOUND_BEFORE.test(before) || RANGE_BEFORE.test(before));
}

/**
 * The numbers the words give, each only when the words give one value for it and nothing unclear. `texts` are what the
 * person typed: the description box and the details under it (never placeholders or hints).
 */
export function numbersFromWords(texts: readonly (string | null | undefined)[]): NumbersFromWords {
  const reading: Reading = { values: new Map(), unclear: new Set() };
  for (const text of texts) {
    if (!text) continue;
    // Each line on its own, lower case, so a number never takes its words from the next line.
    for (const segment of text.slice(0, 4000).toLowerCase().split(/\n+/)) {
      for (const match of segment.matchAll(NUMBER)) readDigits(segment, match.index, match.index + match[0].length, reading);
      for (const match of segment.matchAll(WORD_NUMBER)) readWords(segment, match.index, match.index + match[0].length, match[1], reading);
    }
  }
  const read: NumbersFromWords = {};
  for (const box of ["people", "weekHours", "perHour"] as const) {
    const values = reading.values.get(box);
    if (!reading.unclear.has(box) && values && values.size === 1) read[box] = [...values][0];
  }
  return read;
}
