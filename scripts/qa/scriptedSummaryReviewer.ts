/**
 * SYNTHETIC. The summary line's reviewer (`server/utils/jobSummaryReview.ts`) as the local journey harness scripts it
 * (`answer-journey-local-app.ts`): no model reads anything. It reads each chip by rule, as the real reviewer is asked to
 * judge it, and says false for the kinds of chip a test run showed on Find jobs cards (owner, 2026-12-01: "itself until
 * 5am — like whats going on here"):
 *  - a weight, a size, a time or how often ("11 lb", "5 am", "every night", "30 seconds");
 *  - a pronoun, a form of "be" or a word of time joining words ("They", "is", "itself", "until", "after", "about");
 *  - a capitalised small word after a chip's first word, where a new sentence starts ("shipping The shipping area");
 *  - an item that runs on into a place or a purpose ("carton off the incoming pallet", "bracket for scratches");
 *  - a place that is the item itself.
 * Everything else is true. Each verdict carries a one-line reason. Plain code around it is real: the hold against the
 * job's cap, the deadline, the reading of the answer and the chips it drops.
 */
type Chips = { action: string; item: string; from: string | null; to: string | null };
type Verdict = { sensible: boolean; reason: string };

const MEASURE_OR_TIME =
  /\b\d+(?:[.,]\d+)?\s*(?:lbs?|kgs?|g|oz|mm|cm|m|ft|in|am|pm|h|hrs?|hours?|mins?|minutes?|s|secs?|seconds?|x|%)(?![\p{L}])/iu;
const TIME_WORDS = new Set(['night', 'nights', 'morning', 'mornings', 'evening', 'afternoon', 'daily', 'nightly', 'weekly', 'hourly',
  'every', 'until', 'after', 'before', 'during', 'noon', 'midnight', 'shift', 'shifts', 'hour', 'hours', 'minute', 'minutes']);
const JOINING_WORDS = new Set(['they', 'them', 'it', 'itself', 'themselves', 'is', 'are', 'was', 'were', 'be', 'about', 'this', 'there',
  'we']);
const SENTENCE_STARTS = new Set(['the', 'they', 'it', 'this', 'there', 'we', 'a', 'an', 'each', 'every', 'these', 'those']);
const PLACE_OR_PURPOSE = new Set(['off', 'from', 'onto', 'into', 'between', 'for', 'at', 'on', 'in', 'to']);

/** One chip's verdict by the rules above. */
export function scriptedChipVerdict(slot: keyof Chips, chip: string, chips: Chips): Verdict {
  const words = chip.split(/\s+/).filter(Boolean);
  const lower = words.map(word => word.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, ''));
  if (MEASURE_OR_TIME.test(chip) || lower.some(word => TIME_WORDS.has(word)))
    return { sensible: false, reason: 'A weight, a size or a time, not a label for this slot.' };
  if (lower.some(word => JOINING_WORDS.has(word)))
    return { sensible: false, reason: 'A broken piece of a sentence: it holds a pronoun or a joining word.' };
  if (words.slice(1).some((word, at) => /^\p{Lu}/u.test(word) && SENTENCE_STARTS.has(lower[at + 1])))
    return { sensible: false, reason: 'It runs on into the next sentence.' };
  if (slot === 'item' && lower.slice(1).some(word => PLACE_OR_PURPOSE.has(word)))
    return { sensible: false, reason: 'The item runs on into a place or a purpose.' };
  if ((slot === 'from' || slot === 'to') && chip.toLowerCase() === chips.item.toLowerCase())
    return { sensible: false, reason: 'The place names the item itself.' };
  const label = slot === 'action' ? 'what is done' : slot === 'item' ? 'what it is done to' : slot === 'from' ? 'where it comes from'
    : 'where it goes';
  return { sensible: true, reason: `Reads as ${label}.` };
}

/** The scripted reviewer's answer for the chips it is given, as the model's would be shaped, and a synthetic cost. */
export function scriptedSummaryReview(chips: Chips): { verdicts: Record<string, Verdict | null>; costUsd: number } {
  const verdicts: Record<string, Verdict | null> = {};
  for (const slot of ['action', 'item', 'from', 'to'] as const) {
    const chip = chips[slot];
    verdicts[slot] = chip ? scriptedChipVerdict(slot, chip, chips) : null;
  }
  return { verdicts, costUsd: 0.0003 };
}
