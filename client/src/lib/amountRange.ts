/*
 * An amount range ("500-1000 orders a day") has the digits of a phone number. One rule for the quick screen (`jobAdvice`)
 * and for `contactRedaction`, apart from both so the screen does not pull the whole redaction into the page.
 */

/** A quantity written after a number. */
export const QUANTITY_AFTER = /^\s*(?:boxes|box|cartons?|cases?|totes?|items?|pieces?|units?|pallets?|parts?|bins?|cycles?|picks?|orders?|bottles?|cans?|bags?|trays?|crates?|packages?|parcels?|mm|cm|km|m|kg|g|t|tons?|tonnes?|lbs?|oz|l|litres?|liters?|gallons?|seconds?|minutes?|hours?|days?|a\s+(?:year|month|week|day|shift)|per\b|each\b|every\b|in\s+total\b)(?![\p{L}\p{N}])/iu;

/** A calling word, or a word for a number that reaches someone, before a figure. */
export const CALLED_NEARBY = /\b(?:call|phone|ring|text|dial|tel|telephone|fax|reach|contact|whatsapp|mobile)\b\.?(?:(?:\s+[\p{L}'’]+){0,4}\s+(?:on|at))?(?:\s+(?:me|us|him|her|them|number|no\.?|is))*\s*[:#]?\s*$/iu;
export const NUMBER_TO_REACH = /\b(?:call|phone|ring|text|dial|tel|telephone|fax|reach|contact|whatsapp|mobile|cell|number)\b[^.!?\n]{0,16}$/i;

/** More of what a job counts, and a period soon after a word ("500-1000 small orders a day"). */
const COUNTED_AFTER = /^\s+(?:lines?|sandwich(?:es)?|meals?|towels?|garments?|sheets?)\b/i;
const PERIOD_SOON_AFTER = /^\s+(?:[\p{L}'-]+\s+){1,2}(?:an?|per|each|every)\s+(?:day|night|shift|hour|minute|week|month|year)\b/iu;

const AMOUNT = String.raw`[1-9]\d?,\d{3}|[1-9]\d{0,4}`;
const RANGE = new RegExp(String.raw`^(${AMOUNT})\s*[-–]\s*(${AMOUNT})$`);

/**
 * Whether `text` is a range of two amounts and not a number to reach someone at: the first is smaller, neither starts with
 * a zero, both are round (a multiple of five, as ranges are written and most phone numbers are not), no calling word
 * stands before it and an amount follows it.
 */
export function amountRange(text: string, following: string, preceding: string): boolean {
  const range = RANGE.exec(text.trim());
  if (!range) return false;
  const [low, high] = [range[1], range[2]].map(value => Number(value.replace(",", "")));
  if (low >= high || low % 5 || high % 5) return false;
  if (CALLED_NEARBY.test(preceding) || NUMBER_TO_REACH.test(preceding)) return false;
  return QUANTITY_AFTER.test(following) || COUNTED_AFTER.test(following) || PERIOD_SOON_AFTER.test(following);
}

const RANGE_IN_TEXT = new RegExp(String.raw`(?:${AMOUNT})\s*[-–]\s*(?:${AMOUNT})`, "gu");
/* A further figure or letter joined on either side makes a range part of something longer. No lookbehind: this file is
 * in a page's first load, and an older iPhone cannot read one. */
const JOINED_BEFORE = /(?:[\p{L}\p{N}+(]|\d[\s().,+/–-]{1,3})$/u;
const JOINED_AFTER = /^(?:\p{N}|[\s().,/–-]{1,3}\p{N})/u;

/** The text with its amount ranges blanked, for a screen that only counts digits. */
export function withoutAmountRanges(text: string): string {
  return text.replace(RANGE_IN_TEXT, (match: string, offset: number) => {
    const preceding = text.slice(Math.max(0, offset - 48), offset), following = text.slice(offset + match.length);
    return !JOINED_BEFORE.test(preceding) && !JOINED_AFTER.test(following) && amountRange(match, following, preceding)
      ? " . " : match;
  });
}
