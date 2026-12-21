/**
 * Read the same stated targets in the accepted terms view and the admin counts.
 * A candidate figure is for review only. It cannot establish that a rule was met.
 */
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";

export const WORK_UNITS = ["item", "unit", "order", "box", "package", "carton", "part", "piece", "crate", "case", "pallet", "tote",
  "tray", "bottle", "bag", "towel", "tile", "shipment", "pick", "cycle", "load"] as const;
export interface WorkRate {
  count: number;
  unit: (typeof WORK_UNITS)[number];
  period: "minute" | "hour" | "shift" | "day" | "week";
  /** True only for explicitly good or accepted output. False leaves quality unspecified. */
  good: boolean;
}
export interface WorkCriteria {
  target?: WorkRate;
  shiftHours?: number;
  accuracyPct?: number;
  successRatePct?: number;
  cycleTimeSeconds?: number;
}
const words = (value: unknown, max: number) => typeof value === "string" && value.length <= max ? value : "";
export function numericShiftLength(text: string) {
  return text.replace(/\b(eight|ten|twelve)(?=[ -]hour shifts?\b)/gi, match =>
    match.toLowerCase() === "eight" ? "8" : match.toLowerCase() === "ten" ? "10" : "12");
}

// A small grammar, deliberately restricted to named output and explicit periods.
// Reject ranges, hypotheticals, money and per-person rates instead of reading one endpoint.
const RANGE = /[?$€£~<>±≤]|\d\s*(?:[-–—/×]|to|x|through)\s*\d|\b(?:or|between|up to|under|over|about|around|approx|approximately|maximum|at most|less than|more than)\b/;
const UNCLEAR = /\b(?:maybe|could|might|if|can|not|no|never|used to|example|estimate|proposal|proposed|previous|was|were)\b/;
const EXCLUDED = /[@#]|\b(?:call|phone|text|email|contact|usd|dollars?|reject(?:s|ed)?|fail(?:s|ed)?|damage(?:d)?|defects?|rework)\b/;
const OTHER_BASIS = /(?:\b(?:each|per) |\/)(?:worker|person|packer|picker|sorter|operator|employee|associate|head|robot|machine|line)\b|\d (?:[a-z]+ )?of \d/;
const CURRENT = /^(?:current(?:ly)?|today|now|baseline|(?:we|our (?:team|crew|line|workers)) (?:currently |now )?(?:pack|process|ship|move|sort|fold|finish|produce|inspect|load|pick|complete|handle|make|do)s?)\b/;
const GOAL = /\b(?:goal|target|minimum|must|need|want|required?|we'd like|we would like|we aim)\b/;
const RATE = /\b([1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{0,6}) (?:(good|accepted|packed|completed) )?([a-z]+)(?: into (?:cartons|boxes))?(?: ?\/ ?| (?:per|each|every|an?) )(?:(\d{1,2}(?:\.\d{1,2})?)[ -]hours? )?(minute|min|hour|hr|shift|day|week)\b/g;
const SHIFT = /\b(\d{1,2}(?:\.\d{1,2})?)(?:[ -]hours? shifts?| hours? (?:per|each|a) shift)\b/g;
const PERCENT = /\b(\d{1,3}(?:\.\d{1,3})?) ?% (accuracy|accurate|success(?: rate)?)\b/g;
const CYCLE = /\b(\d{1,5}(?:\.\d{1,3})?) ?(?:seconds?|secs?|s) (?:per|a|each) cycle\b/g;

// Don't turn a fragment of a decimal, signed number, malformed thousands group or ID into a measurement.
const standalone = (line: string, at: number) => at === 0 || /[ :=≥]/.test(line[at - 1]);
function only<T>(values: T[]): T | undefined {
  return values.every(v => v === values[0]) ? values[0] : undefined;
}
function onlyRate(values: WorkRate[]) {
  const first = values[0];
  return values.every(r => r.count === first.count && r.period === first.period && r.unit === first.unit && r.good === first.good)
    ? first : undefined;
}

export function statedWorkOf(description: unknown, successRule: unknown, structured: Record<string, unknown> = {}) {
  const summary = words(description, JOB_DESCRIPTION_MAX_LENGTH), rule = words(successRule, 1000);
  const current: WorkRate[] = [], goals: WorkRate[] = [];
  const hours: number[] = [], accuracy: number[] = [], success: number[] = [], cycles: number[] = [];
  const { successRate, cycleTimeSeconds } = structured;
  if (typeof successRate === "number" && successRate >= 0 && successRate <= 100) success.push(successRate);
  if (typeof cycleTimeSeconds === "number" && cycleTimeSeconds > 0 && cycleTimeSeconds <= 86400) cycles.push(cycleTimeSeconds);

  for (const [source, isRule] of [[summary, false], [rule, true]] as const) {
    for (const part of numericShiftLength(source).toLowerCase().replace(/’/g, "'").replace(/\bin an? (?=\d{1,2}(?:\.\d{1,2})?[ -]hour shift\b)/g, "per ")
      .split(/[;!\n]|[.,](?!\d)|\b(?:but|and) (?=(?:we |target|goal))/)) {
      const line = part.trim().replace(/\s+/g, " ");
      if (!line || RANGE.test(line) || UNCLEAR.test(line) || EXCLUDED.test(line) || OTHER_BASIS.test(line)) continue;
      for (const m of line.matchAll(SHIFT)) {
        const n = Number(m[1]);
        if (standalone(line, m.index) && n > 0 && n <= 24) hours.push(n);
      }

      const now = CURRENT.test(line), wanted = GOAL.test(line);
      if ((now && (wanted || isRule)) || (!now && !wanted && !isRule)) continue;
      for (const m of line.matchAll(RATE)) {
        const count = Number(m[1].replace(/,/g, ""));
        const unit = WORK_UNITS.find(u => m[3] === u || m[3] === u + (u === "box" ? "es" : "s"));
        if (!unit || count > 1_000_000 || !standalone(line, m.index)) continue;
        const period = m[5] === "min" ? "minute" : m[5] === "hr" ? "hour" : m[5] as WorkRate["period"];
        if (m[4] && (period !== "shift" || Number(m[4]) <= 0 || Number(m[4]) > 24)) continue;
        const good = m[2] === "good" || m[2] === "accepted";
        (now ? current : goals).push({ count, unit, period, good });
      }
      if (now) continue;
      // Normalize "Accuracy: 99%" and "Cycle time: 12s" without guessing what an unlabeled number means.
      const labeled = line.replace(/\b(accuracy|success rate)(?::| of| is)? (?:at least )?(\d{1,3}(?:\.\d{1,3})? ?%)/g,
        (_, label, percentage) => percentage + " " + label)
        .replace(/\bcycle time(?::| of| is)? (\d{1,5}(?:\.\d{1,3})? ?(?:seconds?|secs?|s))\b/g, (_, duration) => duration + " per cycle");
      for (const m of labeled.matchAll(PERCENT)) {
        const n = Number(m[1]);
        if (standalone(labeled, m.index) && n <= 100) (m[2].startsWith("success") ? success : accuracy).push(n);
      }
      for (const m of labeled.matchAll(CYCLE)) {
        const n = Number(m[1]);
        if (standalone(labeled, m.index) && n > 0 && n <= 86400) cycles.push(n);
      }
    }
  }
  const criteria: WorkCriteria = {};
  const target = onlyRate(goals);
  if (target) criteria.target = target;
  if (only(hours) !== undefined) criteria.shiftHours = hours[0];
  if (only(accuracy) !== undefined) criteria.accuracyPct = accuracy[0];
  if (only(success) !== undefined) criteria.successRatePct = success[0];
  if (only(cycles) !== undefined) criteria.cycleTimeSeconds = cycles[0];
  return { baseline: onlyRate(current), criteria };
}

/** The caller determines that these terms were agreed. Proposals are never evidence of a deployment. */
export function workCriteriaOf(work: unknown, successRule: unknown): WorkCriteria {
  return statedWorkOf(work, successRule).criteria;
}

/** Output comparison only. A matching count cannot establish quality or completion of the contract. */
export function acceptedOutputComparison(criteria: WorkCriteria, facts: { unit?: string; minutes: number; accepted: number }) {
  const goal = criteria.target;
  if (!goal?.good || goal.unit !== facts.unit || !(facts.minutes > 0)) return null;
  if (goal.period === "shift" && criteria.shiftHours && facts.minutes !== criteria.shiftHours * 60) return null;
  if (goal.period !== "shift" && goal.period !== "hour" && goal.period !== "minute") return null;
  const actual = goal.period === "hour" ? facts.accepted * 60 / facts.minutes
    : goal.period === "minute" ? facts.accepted / facts.minutes : facts.accepted;
  return { actual, target: goal.count, period: goal.period };
}
