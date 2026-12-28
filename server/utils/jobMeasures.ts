import { z } from "zod";
import { goalValues, type JobMeasure } from "../../client/src/lib/jobAdvice";

// The model identifies the measure and pairs the owner's excerpts. Only the
// amounts and bounds in those excerpts may appear on the result page.
export const measure = z.strictObject({
  label: z.string(), goal: z.enum([...goalValues, "other"]),
  currentQuote: z.string().nullable(), targetQuote: z.string(),
  unit: z.enum(["percent", "seconds", "minutes", "hours", "count"]),
});

function bound(before: string, after: string): JobMeasure["bound"] {
  if (/(?:<=|≤|at most|at or below|up to|maximum of)\s*$/i.test(before)) return "≤";
  if (/(?:>=|≥|at least|at or above|minimum of)\s*$/i.test(before)) return "≥";
  // Read the whole negated phrase before its strict suffix ("not more than" includes equality).
  if (/\b(?:no|not)\s+(?:(?:more|greater)\s+than|over|above)\s*$/i.test(before)) return "≤";
  if (/\b(?:no|not)\s+(?:(?:less|fewer)\s+than|under|below)\s*$/i.test(before)) return "≥";
  if (/(?:<|\bbelow|\bunder|less than|fewer than)\s*$/i.test(before)) return "<";
  if (/(?:>|\babove|\bover|more than|greater than)\s*$/i.test(before)) return ">";
  // The unit or a short count phrase may sit between the number and
  // "or fewer". Do not cross a clause boundary or another quantity.
  const suffix = /^\s*(?:[a-z-]+\s+){0,5}or (less|fewer|lower|more|higher)\b/i.exec(after);
  if (suffix) return /^(?:more|higher)$/i.test(suffix[1]) ? "≥" : "≤";
  return "";
}

const units = {
  percent: /^\s*(?:%|percent\b)/i, seconds: /^\s*(?:s|secs?|seconds?)\b/i,
  minutes: /^\s*(?:mins?|minutes?)\b/i, hours: /^\s*(?:h|hrs?|hours?)\b/i,
};

function reading(task: string, raw: string) {
  const quote = raw.trim();
  if (!quote || quote.length > 240) return;
  const hits = [...quote.matchAll(/\d[\d,]*(?:\.\d+)?|\.\d+/g)];
  if (hits.length !== 1) return;
  const token = hits[0][0].replace(/,+$/, "");
  const value = Number(token.replace(/,/g, ""));
  if (!Number.isFinite(value) || value > 1_000_000) return;
  const text = task.toLowerCase(), needle = quote.toLowerCase();
  // A short quote such as "2%" may also occur inside "12%". Only
  // consider complete amounts and don't guess between different bounds.
  let found: { value: number; unit?: keyof typeof units; quote: string; bound: JobMeasure["bound"] } | undefined;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    const start = at + hits[0].index!;
    const before = task.slice(Math.max(0, start - 24), start);
    const after = task.slice(start + token.length, start + token.length + 80);
    if (/(?:[\d.$]|\d,)$/.test(before) || /^(?:\d|[.,]\d)/.test(after)) continue;
    const unit = (Object.keys(units) as (keyof typeof units)[]).find(key => units[key].test(after));
    const comparison = bound(before, unit ? after.replace(units[unit], "") : after);
    if (found && (comparison !== found.bound || unit !== found.unit)) return;
    found = { value, unit, quote: task.slice(at, at + quote.length), bound: comparison };
  }
  return found;
}

export function readMeasures(task: string, raw: unknown, safeLabel: (label: string) => boolean) {
  const metrics: JobMeasure[] = [];
  const quotes: string[] = [];
  if (!Array.isArray(raw)) return { metrics, quotes };
  for (const item of raw) {
    const m = measure.safeParse(item).data;
    if (!m || !safeLabel(m.label) || !m.label.trim() || m.label.length > 48) continue;
    const target = reading(task, m.targetQuote);
    const current = m.currentQuote ? reading(task, m.currentQuote) : undefined;
    if (!target || (m.currentQuote && !current) || (current && current.quote === target.quote)) continue;
    // In “from 12 to 8 minutes” the units are shared. Never invent a unit
    // or silently compare seconds with minutes or counts with percentages.
    if ((target.unit && target.unit !== m.unit) || (current?.unit && current.unit !== m.unit) ||
        (!target.unit && !current?.unit && m.unit !== "count")) continue;
    if (m.unit === "percent" && (target.value > 100 || (current && current.value > 100))) continue;
    if (metrics.some(x => x.label.toLowerCase() === m.label.trim().toLowerCase())) continue;
    metrics.push({ label: m.label.trim(), goal: m.goal, unit: m.unit, current: current?.value,
      target: target.value, bound: target.bound });
    if (current) quotes.push(current.quote);
    quotes.push(target.quote);
    if (metrics.length === 3) break;
  }
  return { metrics, quotes };
}
