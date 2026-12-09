/**
 * A deployment offer drafted from the company's own public website (spec 2026-12-09, "AI speed-ups", part C): one optional
 * press on the offer page of an offer never saved. The server reads the website on the company's record
 * (`server/utils/offerDraft.ts`), and one model call names, for each thing it can support, the listed choice and the exact
 * words on the page it rests on. The model only points at words; it never supplies a value.
 *
 * Plain code decides (`sanitizeOfferDraft`): an item is kept only when its quote is on the page, word for word, and the item
 * checks against the quote alone. A quote that carries an amount of money or a rate is dropped whatever it was quoted for.
 * When a check is in doubt, the item is dropped (owner, 2026-12-09: "i wouldnt want to ever reduce accuracy").
 *
 * Drafted: the kinds of job, the robots (a name, and its kind and maker where the words say them), the heaviest item, and
 * where the company works. Never drafted, and absent from the type: any amount, what the site pays, rates, minimums, weeks,
 * what the site provides, the earliest start, what follows, past work, the booking link and the company's own statements.
 * The draft only fills the form; the company's existing publish press is the only thing that saves an offer.
 */
import { KG_PER_LB } from "./jobFacts";
import { weightFromWords } from "./descriptionFacts";
import { PILOT_MAX_KG_MAX, PILOT_MAX_KG_MIN, PILOT_OFFER_JOB_TYPES, US_STATE_NAMES, usStateCodeOf, type OfferJobType } from "./pilotOffers";
import { ROBOT_KINDS, type RobotKind } from "./robotKinds";

export const OFFER_DRAFT_BUTTON = "Draft my offer from our website";
export const OFFER_DRAFT_LEAD = "We read your public website and fill in what it states. Nothing is saved or shown to anyone until you publish.";
export const OFFER_DRAFTED_NOTE = "Drafted from your website. Check each line.";
export const OFFER_DRAFT_MONEY_NOTE = "What the site pays is never drafted. Set it yourself before you publish.";
export const OFFER_DRAFT_SOURCE_LABEL = "From your website:";
export type OfferDraftFailure = "no_website" | "fetch_failed" | "not_own_site" | "cap" | "no_model" | "nothing_found";
export const OFFER_DRAFT_FAILURES: Record<OfferDraftFailure, string> = {
  no_website: "Your company record has no website, so there is nothing to read. Fill in the offer below.",
  fetch_failed: "We could not read your website just now. Fill in the offer below, or try again later.",
  not_own_site: "Your website sent us to a different address, so we did not read it. Fill in the offer below.",
  cap: "The draft has been used as often as it can be today. Fill in the offer below, or try again tomorrow.",
  no_model: "The draft is not available just now. Fill in the offer below.",
  nothing_found: "We found nothing on your website that we could check word for word. Fill in the offer below.",
};
export const OFFER_DRAFT_FAILURE_CODES = Object.keys(OFFER_DRAFT_FAILURES) as OfferDraftFailure[];
export const isOfferDraftFailure = (value: unknown): value is OfferDraftFailure =>
  typeof value === "string" && (OFFER_DRAFT_FAILURE_CODES as string[]).includes(value);

export interface DraftedKind { kind: string; quote: string }
export interface DraftedRobot { name: string; kind?: string; maker?: string; quote: string }
export interface OfferDraft {
  kinds: DraftedKind[];
  robots: DraftedRobot[];
  maxKg?: { value: number; quote: string };
  states?: { all: boolean; codes: string[]; quote: string };
}

/** At most this many robots are drafted (the form itself holds `FLEET_MAX`). */
export const OFFER_DRAFT_ROBOTS_MAX = 6;
/** A quote longer than this is not a short phrase from the page: dropped. */
export const OFFER_DRAFT_QUOTE_MAX = 300;
const NAME_MIN = 2;
const NAME_MAX = 40;
const MIN_QUOTE = 12;

/* ------------------------------------------------------------------------------------------------ the quote */

const normalized = (value: string) => value.toLowerCase()
  .replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, "\"").replace(/[–—]/g, "-")
  .replace(/\s+/g, " ").trim();

/**
 * The quote, found word for word in the text (case, spacing and typographic quotes aside), at least 12 characters: the
 * same rule as the company check's `quoteOnPage` (`server/utils/companyCheck.ts`), here so the page's own code reads it.
 */
export function quoteInText(quote: string, text: string): boolean {
  const needle = normalized(quote).replace(/^["'.\s]+|["'.\s]+$/g, "");
  return needle.length >= MIN_QUOTE && normalized(text).includes(needle);
}

/** Words that are an amount of money or a rate: a currency sign or word, or a number said per hour, day, week, month or year. */
const CURRENCY = /[$€£¥₹¢]|\b(?:usd|eur|gbp|dollars?|euros?|cents?)\b/i;
const PER_TIME = /(?:\bper\s+(?:robot[\s-]*)?|\ban?\s+|\/\s*)(?:hours?|hrs?|days?|weeks?|wks?|months?|mos?|years?|yrs?)\b/i;
const PRICE_WORDS = /\b(?:price[sd]?|pricing|fees?|cost(?:s|ing)?|rates?|subscriptions?|per[\s-]+(?:robot[\s-]*)?(?:hour|day|week|month|year))\b/i;
function saysMoney(quote: string): boolean {
  return CURRENCY.test(quote) || (/\d/.test(quote) && PER_TIME.test(quote)) || PRICE_WORDS.test(quote);
}
/** Words that say a kind of job or a place is not done, or not yet. */
const NOT_SO = /\b(?:not|no|never|don'?t|doesn'?t|isn'?t|aren'?t|won'?t|without|except|excluding|unlike|instead of|soon|coming|plan(?:s|ned|ning)?|future|someday|hope|if)\b/i;

/** Whole words or phrases (a space matches spaces or a hyphen); one ending in `*` is a stem and matches any word it starts. */
function phrase(entry: string): RegExp {
  const stem = entry.endsWith("*");
  const body = (stem ? entry.slice(0, -1) : entry).split(/\s+/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s-]+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${stem ? "" : "(?![\\p{L}\\p{N}])"}`, "iu");
}
/** The quote has a word of every group, and none of `not`. */
type WordRule = { all: readonly (readonly string[])[]; not?: readonly string[] };
function saysWords(quote: string, rule: WordRule): boolean {
  return rule.all.every(group => group.some(entry => phrase(entry).test(quote)))
    && !(rule.not ?? []).some(entry => phrase(entry).test(quote));
}

/**
 * Each kind of job's own words, from its label. A quote drafts a kind only when it has a word of each group. "Other hands-on
 * jobs" has no words safe enough, so it is never drafted.
 */
export const KIND_WORDS: Readonly<Partial<Record<OfferJobType, WordRule>>> = {
  pick_and_place: { all: [["pick and place", "pick & place", "picking", "bin picking", "piece picking", "order picking"]] },
  palletizing: { all: [["palletiz*", "palletis*", "depalletiz*", "depalletis*"]] },
  machine_tending: { all: [["machine tend*", "cnc tend*", "tending machines", "tends machines"]] },
  transport: { all: [["transport*", "moving", "move", "moves", "haul*", "tow*", "deliver*"],
    ["tote*", "cart*", "pallet", "pallets", "material*", "goods", "inventory", "parts", "boxes", "cases", "cartons", "loads", "parcels", "packages"]] },
  unloading: { all: [["unload*", "devann*", "destuff*"]] },
  cleaning: { all: [["cleaning", "scrub*", "mopping", "vacuuming", "sweeping", "disinfect*"]] },
  laundry_folding: { all: [["fold*"], ["laundry", "linen*", "towel*", "garment*", "clothes", "clothing", "shirts"]] },
  sorting: { all: [["sorting", "sorter*", "sortation"]] },
  packing_kitting: { all: [["packing", "kitting", "pack out", "packout", "bagging", "case packing"]] },
  food_portioning: { all: [["portion*", "plating", "assembl*"], ["food*", "meal*", "ingredient*"]] },
};

/** Each kind of robot's own words, from its label. "Other" has none, so a robot's kind is never drafted as other. */
export const ROBOT_KIND_WORDS: Readonly<Partial<Record<RobotKind, WordRule>>> = {
  arm: { all: [["robot arm", "robot arms", "robotic arm", "robotic arms", "industrial arm", "industrial arms", "fixed arm", "fixed arms",
    "six axis", "6 axis"]], not: ["mobile", "wheeled", "wheels", "amr", "amrs", "humanoid*", "cobot*", "collaborative"] },
  cobot: { all: [["cobot", "cobots", "collaborative robot", "collaborative robots", "collaborative arm", "collaborative arms"]],
    not: ["mobile", "wheeled", "amr", "amrs"] },
  mobile_arm: { all: [["mobile", "wheeled", "amr", "amrs"], ["arm", "arms", "manipulator", "manipulators"]] },
  mobile: { all: [["amr", "amrs", "autonomous mobile robot", "autonomous mobile robots", "mobile robot", "mobile robots", "agv", "agvs"]],
    not: ["arm", "arms", "manipulator*", "humanoid*", "forklift*"] },
  forklift: { all: [["forklift*", "fork lift*", "fork truck*"]] },
  humanoid: { all: [["humanoid*"]] },
  humanoid_wheeled: { all: [["humanoid*"], ["wheel*"]] },
  quadruped: { all: [["quadruped*", "four legged", "legged robot", "legged robots", "robot dog", "robot dogs"]] },
  cleaning: { all: [["cleaning robot", "cleaning robots", "scrubber*", "robot vacuum*", "robotic vacuum*"]] },
  gantry: { all: [["gantry", "gantries"]] },
};

/** Words that say the weight is what a robot handles. */
const HANDLES = /(?<![\p{L}\p{N}])(?:payload|lift(?:s|ed|ing)?|carr(?:y|ies|ying)|handl(?:e|es|ing)|up[\s-]+to)(?![\p{L}\p{N}])/iu;
const ONE_WEIGHT = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*-?\s*(?:lbs?|pounds?|kgs?|kilos?|kilograms?)(?![\p{L}\p{N}])/giu;
/** Words that say every US state. */
const EVERY_STATE = /\b(?:nationwide|nation-wide|all 50 states|all fifty states|every (?:us |u\.s\. )?state|(?:across|throughout) (?:the )?(?:us|u\.s\.|usa|u\.s\.a\.|united states|continental (?:us|u\.s\.|united states)))(?![\p{L}])/iu;
/** State names, the longest first, so "West Virginia" is never read as Virginia too. */
const STATE_NAMES = Object.values(US_STATE_NAMES).sort((a, b) => b.length - a.length);

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const textOf = (value: unknown): string => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

/** The quote, when it is a string on the page, short, and carries no money. */
function checkedQuote(value: unknown, pageText: string): string | null {
  const quote = textOf(value);
  if (!quote || quote.length > OFFER_DRAFT_QUOTE_MAX || saysMoney(quote) || !quoteInText(quote, pageText)) return null;
  return quote;
}
/** Words inside the quote as whole words (case and spacing aside). */
function inQuote(words: string, quote: string): boolean {
  return Boolean(words) && phrase(words).test(quote.replace(/\s+/g, " "));
}

function kindsOf(raw: unknown, pageText: string): DraftedKind[] {
  const kept: DraftedKind[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const entry = record(item);
    const kind = entry?.kind;
    if (typeof kind !== "string" || !(PILOT_OFFER_JOB_TYPES as readonly string[]).includes(kind) || kept.some(found => found.kind === kind)) continue;
    const rule = KIND_WORDS[kind as OfferJobType];
    const quote = checkedQuote(entry?.quote, pageText);
    if (!rule || !quote || NOT_SO.test(quote) || !saysWords(quote, rule)) continue;
    kept.push({ kind, quote });
  }
  return kept;
}

function robotsOf(raw: unknown, pageText: string): DraftedRobot[] {
  const kept: DraftedRobot[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (kept.length >= OFFER_DRAFT_ROBOTS_MAX) break;
    const entry = record(item);
    const name = textOf(entry?.name);
    const quote = checkedQuote(entry?.quote, pageText);
    if (!quote || name.length < NAME_MIN || name.length > NAME_MAX || /[<>]/.test(name) || !inQuote(name, quote)) continue;
    if (kept.some(found => found.name.toLowerCase() === name.toLowerCase())) continue;
    const kind = entry?.kind;
    const rule = typeof kind === "string" && (ROBOT_KINDS as readonly string[]).includes(kind) ? ROBOT_KIND_WORDS[kind as RobotKind] : undefined;
    const maker = textOf(entry?.maker);
    const makerKept = maker.length >= NAME_MIN && maker.length <= NAME_MAX && !/[<>]/.test(maker) && inQuote(maker, quote)
      && maker.toLowerCase() !== name.toLowerCase();
    kept.push({ name, ...(rule && saysWords(quote, rule) ? { kind: kind as string } : {}), ...(makerKept ? { maker } : {}), quote });
  }
  return kept;
}

function maxKgOf(raw: unknown, pageText: string): OfferDraft["maxKg"] {
  const quote = checkedQuote(record(raw)?.quote, pageText);
  if (!quote || !HANDLES.test(quote) || (quote.match(ONE_WEIGHT) ?? []).length !== 1) return undefined;
  const code = weightFromWords(quote);
  const parsed = code ? /^(\d+(?:\.\d+)?)(lb)?$/.exec(code) : null;
  if (!parsed) return undefined;
  const value = parsed[2] ? Math.floor(Number(parsed[1]) * KG_PER_LB) : Number(parsed[1]);
  if (!Number.isFinite(value) || value < PILOT_MAX_KG_MIN || value > PILOT_MAX_KG_MAX) return undefined;
  return { value, quote };
}

function statesOf(raw: unknown, pageText: string): OfferDraft["states"] {
  const quote = checkedQuote(record(raw)?.quote, pageText);
  if (!quote || NOT_SO.test(quote)) return undefined;
  if (EVERY_STATE.test(quote)) return { all: true, codes: [], quote };
  // "Washington, D.C." is the District, never the state.
  let rest = quote.replace(/\bWashington,?\s+D\.?\s?C\.?/g, " District of Columbia ");
  const codes: string[] = [];
  for (const name of STATE_NAMES) {
    const pattern = new RegExp(`(?<![\\p{L}])${name.replace(/\s+/g, "\\s+")}(?![\\p{L}])`, "gu");
    if (!pattern.test(rest)) continue;
    const code = usStateCodeOf(name);
    if (code && !codes.includes(code)) codes.push(code);
    rest = rest.replace(pattern, " ");
  }
  return codes.length ? { all: false, codes, quote } : undefined;
}

/**
 * Keeps an item only when its quote is in `pageText` (as `quoteOnPage` matches) and the item checks against the quote alone.
 * Unknown keys are dropped. `raw` is the model's answer (`company_offer_draft`): `kinds` [{ kind, quote }], `robots`
 * [{ name, kind?, maker?, quote }], `max_payload` { quote }, `places` { quote }; anything else in it is never read.
 */
export function sanitizeOfferDraft(raw: unknown, pageText: string): OfferDraft {
  const answer = record(raw) ?? {};
  const text = typeof pageText === "string" ? pageText : "";
  const maxKg = maxKgOf(answer.max_payload, text);
  const states = statesOf(answer.places, text);
  return { kinds: kindsOf(answer.kinds, text), robots: robotsOf(answer.robots, text), ...(maxKg ? { maxKg } : {}), ...(states ? { states } : {}) };
}

export function offerDraftIsEmpty(draft: OfferDraft): boolean {
  return draft.kinds.length === 0 && draft.robots.length === 0 && !draft.maxKg && !draft.states;
}
