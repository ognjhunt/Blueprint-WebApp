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
  + "|drums|sacks|products|skus|loads|dishes|pouches|envelopes|panels|tiles|mm|cm|kg|g|lbs?|oz|pounds|tons|tonnes|gallons|lit(?:re|er)s)(?![\\p{L}\\p{N}-])";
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
  const after = following.split(/[\r\n]/, 1)[0];
  // "450-2500 Boxes arrive at noon": a capital starts another sentence.
  if (/^\s*\p{Lu}\p{Ll}/u.test(after)) return false;
  return AMOUNT_AFTER.some(shape => shape.test(after.toLowerCase()));
}

const RANGE_IN_TEXT = new RegExp(String.raw`(?:${AMOUNT})\s*[-–]\s*(?:${AMOUNT})`, "gu");

/** The text with its amount ranges blanked, for a screen that only counts digits. */
export function withoutAmountRanges(text: string): string {
  return text.replace(RANGE_IN_TEXT, (match: string, offset: number) =>
    amountRange(match, text.slice(offset + match.length), text.slice(Math.max(0, offset - 48), offset)) ? " . " : match);
}
