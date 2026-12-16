/**
 * The estimate a site sees before it posts its job (owner, 2026-12-16: "Describe your job, estimate your savings and find
 * companies that could help"; this reverses the 2026-12-14 design's "no wages, no calculators"): what the job costs the
 * site now, what a robot would have to cost to break even, and, for a company whose offer takes this kind of job, what
 * its own terms come to for this job and the difference.
 *
 * Pure maths, numbers in and numbers out; words only where a page needs a line. Every amount is formatted at run time by
 * `usd()` or `usdCents()` (the price copy guard reads literal amounts in source). Pay an hour is the site's own number and
 * never leaves the browser (`describedJob.ts`). A company's figure is its own, not a quote; Fullshift states none.
 */
import type { OfferJobType, PilotOfferTerms } from "./pilotOffers";

/** What the site typed: people on the job, hours a week, pay an hour and how many times an hour the job is done. */
export interface EstimateNumbers { people: number | null; weekHours: number | null; payAnHour: number | null; perHour: number | null }

/** The example the boxes start with (owner, 2026-12-16: example numbers, labelled as examples): one person packing orders. */
export const EXAMPLE_NUMBERS = Object.freeze({ people: 1, weekHours: 40, payAnHour: 25, perHour: 40 } as const);

/** A number the maths can use: finite and above zero; anything else is a missing number. */
const usable = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Hours a month from hours a week: × 52 ÷ 12. */
export const hoursAMonth = (weekHours: number): number => weekHours * 52 / 12;

/** What the job costs the site a month now: people × hours a month × pay an hour; null when a number is missing. */
export function todayAMonth(n: EstimateNumbers): number | null {
  return usable(n.people) && usable(n.weekHours) && usable(n.payAnHour) ? n.people * hoursAMonth(n.weekHours) * n.payAnHour : null;
}

/** What a robot would have to cost an hour to cost the same as the people doing the job: people × pay an hour. */
export function breakEvenAnHour(n: EstimateNumbers): number | null {
  return usable(n.people) && usable(n.payAnHour) ? n.people * n.payAnHour : null;
}

/** The same for each time the job is done: break-even an hour ÷ times an hour. */
export function breakEvenAnItem(n: EstimateNumbers): number | null {
  const anHour = breakEvenAnHour(n);
  return anHour !== null && usable(n.perHour) ? anHour / n.perHour : null;
}

/** How many robots keep up with the job: max(1, ceil(times an hour ÷ the robot's pace)); 1 when either is not known. */
export function robotsNeeded(perHour: number | null, itemsPerHour?: number): number {
  return usable(perHour) && usable(itemsPerHour) ? Math.max(1, Math.ceil(perHour / itemsPerHour)) : 1;
}

/** A company's terms for this job, a month: the least and the most, and how many robots that counts. */
export interface MonthlyFigure { low: number; high: number; robots: number }

/** One fleet robot's figure a month for `robots` of it: its hourly rate, else its weekly, else its monthly; a daily rate alone gives none. */
function robotAMonth(rates: NonNullable<NonNullable<PilotOfferTerms["fleet"]>[number]["rates"]>, robots: number,
  weekHours: number | null): number | null {
  if (usable(rates.hour) && usable(weekHours)) return robots * hoursAMonth(weekHours) * rates.hour;
  if (usable(rates.week)) return robots * rates.week * 52 / 12;
  if (usable(rates.month)) return robots * rates.month;
  return null;
}

/**
 * What a company's own terms come to a month for this job, or null when they give no monthly figure: a total once,
 * nothing, not stated yet, a daily rate alone, or a number the figure needs is missing. An hourly robot rate without
 * hours a week falls back to the robot's weekly, then monthly rate.
 */
export function offerAMonth(terms: PilotOfferTerms, n: Pick<EstimateNumbers, "weekHours" | "perHour">): MonthlyFigure | null {
  const robots = robotsNeeded(n.perHour, terms.itemsPerHour);
  const pays = terms.sitePays;
  switch (pays.kind) {
    case "by_robot": {
      const figures = (terms.fleet ?? []).flatMap(robot => {
        const figure = robot.rates ? robotAMonth(robot.rates, robots, n.weekHours) : null;
        return figure === null ? [] : [figure];
      });
      return figures.length ? { low: Math.min(...figures), high: Math.max(...figures), robots } : null;
    }
    case "monthly":
      return { low: pays.low, high: pays.high, robots };
    case "per_item":
      if (!usable(n.perHour) || !usable(n.weekHours)) return null;
      return { low: n.perHour * hoursAMonth(n.weekHours) * pays.low, high: n.perHour * hoursAMonth(n.weekHours) * pays.high, robots };
    default:
      return null;
  }
}

/** What the site would save a month: positive saves, negative costs more; `low` ≤ `high`. */
export interface Saving { low: number; high: number }

/** Today's figure less the company's: its most gives the least saved, its least the most. Null when either is missing. */
export function savingAMonth(today: number | null, figure: MonthlyFigure | null): Saving | null {
  if (today === null || !Number.isFinite(today) || !figure) return null;
  return { low: today - figure.high, high: today - figure.low };
}

/**
 * The saving in one short line, read in whole dollars: "Saves … a month", "Costs … more a month", a range of either, or,
 * for a range from costing more to saving, both in one line. A difference under half a dollar reads as about the same.
 */
export function savingInWords(s: Saving): { words: string; tone: "saves" | "costs" | "mixed" } {
  const low = Math.round(s.low) || 0, high = Math.round(s.high) || 0;
  if (low === high) {
    if (low > 0) return { words: `Saves ${usd(low)} a month`, tone: "saves" };
    if (low < 0) return { words: `Costs ${usd(-low)} more a month`, tone: "costs" };
    return { words: "Costs about the same", tone: "mixed" };
  }
  if (low > 0) return { words: `Saves ${usd(low)} to ${usd(high)} a month`, tone: "saves" };
  if (high < 0) return { words: `Costs ${usd(-high)} to ${usd(-low)} more a month`, tone: "costs" };
  if (low === 0) return { words: `Saves up to ${usd(high)} a month`, tone: "saves" };
  if (high === 0) return { words: `Costs up to ${usd(-low)} more a month`, tone: "costs" };
  return { words: `Could save up to ${usd(high)} or cost up to ${usd(-low)} more a month`, tone: "mixed" };
}

/** A company's own hourly rate range for the job's hours: each end × hours a month. */
export function ownRateAMonth(hourly: { low: number; high: number }, weekHours: number): { low: number; high: number } {
  const hours = hoursAMonth(weekHours);
  return { low: hourly.low * hours, high: hourly.high * hours };
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const CENTS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DOLLAR = "$";
const signed = (n: number, digits: string) => `${n < 0 && digits !== "0" && digits !== "0.00" ? "-" : ""}${DOLLAR}${digits}`;
/** Whole dollars with thousands separators. */
export function usd(n: number): string {
  return signed(n, WHOLE.format(Math.abs(Math.round(n))));
}
/** Dollars and cents, two decimals: for a figure under ten dollars. */
export function usdCents(n: number): string {
  return signed(n, CENTS.format(Math.abs(n)));
}

/**
 * The one thing done each time, by kind of job, for "… an hour" and "… each" (owner, 2026-12-16: "Orders an hour" for
 * packing). Plain nouns; a kind with no clear one says "time".
 */
const ITEM_NOUNS: Readonly<Partial<Record<OfferJobType, string>>> = {
  pick_and_place: "item", palletizing: "case", machine_tending: "part", transport: "trip", unloading: "case",
  laundry_folding: "piece", sorting: "item", packing_kitting: "order", food_portioning: "portion",
};
/** "order", "case", "item" …; "time" when the kind is unknown or has no plain noun. */
export function itemNoun(kind: OfferJobType | null): string {
  return (kind && ITEM_NOUNS[kind]) || "time";
}
/** The label of the times-an-hour box: "Orders an hour", "Cases an hour" …, "Times an hour" when the kind is unknown. */
export function perHourLabel(kind: OfferJobType | null): string {
  const noun = itemNoun(kind);
  return `${noun[0].toUpperCase()}${noun.slice(1)}s an hour`;
}
