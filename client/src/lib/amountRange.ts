/*
 * An amount range ("500-1000 orders a day") has the digits of a phone number. One rule for the quick screen (`jobAdvice`)
 * and for `contactRedaction`, apart from both so the screen does not pull the whole redaction into the page.
 */

/** A calling word, or a word for a number that reaches someone, before a figure. */
export const CALLED_NEARBY = /\b(?:call|phone|ring|text|dial|tel|telephone|fax|reach|contact|whatsapp|mobile)\b\.?(?:(?:\s+[\p{L}'’]+){0,4}\s+(?:on|at))?(?:\s+(?:me|us|him|her|them|number|no\.?|is))*\s*[:#]?\s*$/iu;
export const NUMBER_TO_REACH = /\b(?:call|phone|ring|text|dial|tel|telephone|fax|reach|contact|whatsapp|mobile|cell|number)\b[^.!?\n]{0,16}$/i;

/*
 * What makes the figures an amount: a plural the job counts, straight after them, or a period. Everything else stays a
 * phone number, so nothing here is a way to say when or whom to call: no "days", "every day", "twice a day", "a day
 * ahead", "can" or "m" ("450-2500 can help", "450-2500 M-F").
 */
const COUNTED = "(?:boxes|cartons|cases|totes|items|pieces|units|pallets|parts|bins|cycles|picks|orders|bottles|cans|bags|trays"
  + "|crates|packages|parcels|lines|sandwiches|meals|towels|garments|sheets|kits|packs|rolls|plates|jars|tubs|racks|containers"
  + "|drums|sacks|products|skus|loads|dishes|pouches|envelopes|letters|labels|panels|tiles|mm|cm|kg|g|lbs?|oz|pounds|tons|tonnes|gallons|lit(?:re|er)s)(?![\\p{L}\\p{N}-])";
const PERIOD = "(?:day|night|shift|hour|hr|minute|min|week|month|year)\\b(?!['’])";
/** "a day ahead", "a day or two before" and "a night shift" say when to call, not how many. */
const NOT_AHEAD = "(?!\\s+(?:ahead|before|early|earlier|in\\s+advance|or|later|notice|prior|shift|job|crew|team|off)\\b)";
/** Words in "s" that no job counts, before "a day" ("three times a day", "Dana works a day"). */
const NOT_COUNTED = "(?:times|days|hours|minutes|mins|hrs|is|was|has|does|runs|works|needs|takes|starts|answers|leaves|gets|gives|wants|as|us|this|its|always|sometimes|plus|unless|across|perhaps)\\b";
const AMOUNT_AFTER = [
  `\\s+${COUNTED}(?!\\s+(?:desk|dept|department|office|counter|manager|line|team|up|the|our)\\b)`, // "orders a day"; no "parts desk", "picks up"
  `(?:\\s+[\\p{L}'-]+)?\\s+(?!${NOT_COUNTED})[\\p{L}'-]+s\\s+an?\\s+${PERIOD}${NOT_AHEAD}`, // "small orders a day", "burgers a day"
  `\\s+an?\\s+${PERIOD}${NOT_AHEAD}`, // "a day"
  `(?:\\s+(?!(?:once|twice|times?)\\b)[\\p{L}'-]+){0,2}\\s+per\\s+${PERIOD}`, // "blue widgets per shift"
  `\\s*\\/\\s*${PERIOD}`, // "/day"
].map(shape => new RegExp(`^${shape}`, "u"));

const AMOUNT = String.raw`[1-9]\d?,\d{3}|[1-9]\d{0,4}`;
const RANGE = new RegExp(String.raw`^(${AMOUNT})\s*[-–]\s*(${AMOUNT})$`);
/** A number a range of amounts starts or ends at: a multiple of 10 or of 25. Few phone numbers are, in both halves. */
const round = (value: number) => value % 10 === 0 || value % 25 === 0;
/** A letter or a further figure joined before a range makes it part of something longer ("415, 450-2500"). No lookbehind:
 * this file is in a page's first load, and an older iPhone cannot read one. */
const JOINED_BEFORE = /(?:[\p{L}\p{N}+(]|\d[\s().,+/–—-]{1,3})$/u;

/** Whether `text` is a range of two amounts, by what stands before and after it, and not a number to reach someone at. */
export function amountRange(text: string, following: string, preceding: string): boolean {
  const range = RANGE.exec(text.trim());
  if (!range) return false;
  const [low, high] = [range[1], range[2]].map(value => Number(value.replace(",", "")));
  if (low >= high || !round(low) || !round(high)) return false;
  if (JOINED_BEFORE.test(preceding) || CALLED_NEARBY.test(preceding) || NUMBER_TO_REACH.test(preceding)) return false;
  return amountFollows(following);
}
/** "450-2500 Boxes arrive at noon": a capital starts another sentence. */
const NEW_SENTENCE = /^\s*\p{Lu}\p{Ll}/u;
function amountFollows(following: string): boolean {
  const after = following.split(/[\r\n]/, 1)[0];
  return !NEW_SENTENCE.test(after) && AMOUNT_AFTER.some(shape => shape.test(after.toLowerCase()));
}

const RANGE_IN_TEXT = new RegExp(String.raw`(?:${AMOUNT})\s*[-–]\s*(?:${AMOUNT})`, "gu");

/** The text with its amount ranges blanked, for a screen that only counts digits. */
export function withoutAmountRanges(text: string): string {
  return text.replace(RANGE_IN_TEXT, (match: string, offset: number) =>
    amountRange(match, text.slice(offset + match.length), text.slice(Math.max(0, offset - 48), offset)) ? " . " : match);
}

const JOINED_AFTER = /^(?:\p{N}|[\s().,/–-]{1,3}\p{N})/u;

/** A word for reaching someone. Anywhere in a figure's own sentence, it leaves the figure a number to reach someone at. */
const REACHING = /\b(?:call(?:s|ing)?|(?:tele)?phones?|phoning|ring(?:s|ing)?|text(?:s|ing)?|dial(?:s|l?ing)?|tel|fax|reach(?:ed)?|contacts?|whatsapp|mobile|mob|cell|sms|ph|tlf|hotline|extension|ext|(?:my|our|his|her|their|[a-z]+['’]s)\s+(?:[a-z]+\s+)?number)\b/i;
function reachesSomeone(before: string, after: string): boolean {
  const sentences = (text: string) => text.replace(/([^\s.!?][.!?]+)\s+(?=\p{Lu})/gu, "$1\n").split(/[\r\n]/);
  return REACHING.test(sentences(before).pop()!) || REACHING.test(sentences(after)[0]);
}

/* A unit of size or weight, or a thing a job counts. */
const SIZED_AFTER = /^\s*(?:lbs?|oz|kg|g|mm|cm|m|l|inch(?:es)?|feet|ft|boxes|cartons?|cases?|totes?|bags?|trays?|crates?|bottles?|cans?)(?![\p{L}\p{N}])/iu;
const SIZES = String.raw`[1-9]\d{0,2}(?:[^\S\n]+[1-9]\d{0,2}){2,}`;
const SIZE_LIST = new RegExp(`^${SIZES}$`);
const SIZE_LIST_IN_TEXT = new RegExp(SIZES, "g");

/**
 * Whether `text` is a list of sizes and not a telephone number in pairs or threes, given all the text on either side:
 * three or more figures of up to three digits, each larger than the last, none starting with a zero, in a sentence with no
 * word for reaching someone. After "sizes" any such list below 100 is one ("sizes 35 36 37 38"). After "bags of", or
 * before a unit, only a regular one: all even or all in fives ("bags of 25 50 100", "24 36 48 60 inches"), which few
 * telephone numbers are.
 */
export function sizeList(text: string, following: string, preceding: string): boolean {
  const list = text.trim();
  if (!SIZE_LIST.test(list)) return false;
  const sizes = list.split(/\s+/).map(Number);
  if (!sizes.every((size, index) => !index || size > sizes[index - 1])) return false;
  if (NUMBER_TO_REACH.test(preceding.slice(-48)) || reachesSomeone(preceding, following)) return false;
  if (/\bsizes?\s*:?\s*$/i.test(preceding) && sizes.every(size => size < 100)) return true;
  if (!sizes.every(size => size % 2 === 0) && !sizes.every(size => size % 5 === 0)) return false;
  return /\b(?:sizes?|bags?\s+of)\s*:?\s*$/i.test(preceding) || (SIZED_AFTER.test(following) && !NEW_SENTENCE.test(following));
}

/* A count written out: seven to nine digits, or thousands set apart by dots or spaces whose first group is too short to
 * be how a telephone number is grouped ("1.200.000", never "612 345 678"). */
const COUNT_IN_TEXT = /[1-9]\d?(?:\.\d{3}){2}|[1-9]\d?(?: \d{3}){2}|[1-9]\d{6,8}/g;
/** A label that makes a figure a reference number ("part 7731204", "SKU: 7731204"). Not "parts" or "items", which name a
 * department ("ask Dana in parts 5551234"), nor "lot" on its own, a place. */
const REFERENCE = String.raw`(?:part|skus?|upcs?|eans?|batch|model|serial|item|barcode|lot(?=\s+(?:numbers?|no|codes?|ids?)\b))(?:\s+(?:numbers?|nos?\.?|codes?|ids?))?\s*[:#]?\s*$`;
const REFERENCE_BEFORE = new RegExp(String.raw`\b${REFERENCE}`, "i");
/** "For part 5551234" says what to ask for. */
const ASKED_FOR = new RegExp(String.raw`\b(?:to|for)\s+(?:an?\s+|the\s+)?${REFERENCE}`, "i");

/**
 * The text with its lists of sizes, its counts ("1200000 units") and its reference numbers ("part 7731204") blanked, for
 * the screen that only counts digits. A count is round to a hundred, as volumes are written and few telephone numbers
 * are, with an amount after it. Nothing in a sentence with a word for reaching someone is blanked.
 */
export function withoutPlainFigures(text: string): string {
  const blanked = (plain: (figure: string, before: string, after: string) => boolean) => (match: string, offset: number, whole: string) => {
    const before = whole.slice(0, offset), after = whole.slice(offset + match.length);
    return !JOINED_BEFORE.test(before.slice(-48)) && !JOINED_AFTER.test(after) && plain(match, before, after) ? " . " : match;
  };
  return text
    .replace(SIZE_LIST_IN_TEXT, blanked((figure, before, after) => sizeList(figure, after, before)))
    .replace(COUNT_IN_TEXT, blanked((figure, before, after) => {
      const near = before.slice(-48);
      if (reachesSomeone(before, after)) return false;
      if (/^\d+$/.test(figure) && REFERENCE_BEFORE.test(near)) return !ASKED_FOR.test(near);
      return Number(figure.replace(/\D/g, "")) % 100 === 0 && !NUMBER_TO_REACH.test(near) && amountFollows(after);
    }));
}
