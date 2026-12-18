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

/**
 * The pay an hour a box starts with, by kind of job (owner, 2026-12-16: "BLS pay, empty pace"). Kept as numbers, never
 * written with a currency sign here (the price copy guard reads literal amounts in source); the page formats them.
 *
 * Source: U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics, national, May 2025, news release
 * Table 1 (https://www.bls.gov/news.release/ocwage.t01.htm), published 2026-05-15, read 2026-12-16. The median hourly
 * wage of the closest occupation, rounded to the dollar:
 * - packing_kitting 17: Packers and packagers, hand, 17.44.
 * - laundry_folding 17: Laundry and dry-cleaning workers, 16.78.
 * - food_portioning 17: Food preparation workers, 16.98.
 * - sorting 18 and pick_and_place 18: Stockers and order fillers, 17.95.
 * - cleaning 18: Janitors and cleaners, except maids and housekeeping cleaners, 17.71.
 * - palletizing 19, unloading 19 and transport 19 (moving things between places): Laborers and freight, stock, and
 *   material movers, hand, 19.35.
 * - machine_tending 20: Machine feeders and offbearers, 19.82.
 * The laundry, food preparation and janitors rows were read twice through a summarising reader, with the same values
 * both times, not word for word from the table.
 *
 * "other", and no kind read yet, keep 25: close to the average wages and salaries of production, transportation and
 * material moving occupations in private industry, 25.21 an hour (BLS Employer Costs for Employee Compensation,
 * September 2026, Table 4, https://www.bls.gov/news.release/ecec.t04.htm, read 2026-12-16).
 *
 * The pace (times an hour) has no starting number: published by-hand figures were thin and mostly from equipment makers.
 */
export const EXAMPLE_PAY_BY_KIND: Readonly<Record<OfferJobType, number>> = Object.freeze({
  packing_kitting: 17, laundry_folding: 17, food_portioning: 17,
  sorting: 18, pick_and_place: 18, cleaning: 18,
  palletizing: 19, unloading: 19, transport: 19,
  machine_tending: 20,
  other: 25,
});
/** The pay an hour when no kind is read yet (as `other`). */
export const EXAMPLE_PAY_GENERAL = 25;

/** The example the boxes start with before a kind is read (owner, 2026-12-16: example numbers, labelled as examples). */
export const EXAMPLE_NUMBERS: Readonly<EstimateNumbers> = Object.freeze({ people: 1, weekHours: 40, payAnHour: EXAMPLE_PAY_GENERAL, perHour: null });

/** The example for a kind of job: one person, 40 hours a week, the kind's pay an hour, and no pace. */
export function exampleNumbersFor(kind: OfferJobType | null | undefined): EstimateNumbers {
  return { ...EXAMPLE_NUMBERS, payAnHour: kind ? EXAMPLE_PAY_BY_KIND[kind] ?? EXAMPLE_PAY_GENERAL : EXAMPLE_PAY_GENERAL };
}

/**
 * The numbers shown for a kind: each number the person changed as they left it, every other the kind's example. So an
 * untouched box follows the kind when it changes, and a changed box never moves.
 */
export function numbersWithExample(numbers: EstimateNumbers | null | undefined,
  touched: Readonly<Record<keyof EstimateNumbers, boolean>> | null | undefined, kind: OfferJobType | null | undefined): EstimateNumbers {
  const example = exampleNumbersFor(kind);
  const pick = (key: keyof EstimateNumbers) => (touched?.[key] && numbers ? numbers[key] : example[key]);
  return { people: pick("people"), weekHours: pick("weekHours"), payAnHour: pick("payAnHour"), perHour: pick("perHour") };
}

/** Only stated figures and deliberate edits belong in a customer's comparison. */
export function customerNumbers(n: EstimateNumbers, touched: Readonly<Record<keyof EstimateNumbers, boolean>>): EstimateNumbers {
  return { people: touched.people ? n.people : null, weekHours: touched.weekHours ? n.weekHours : null,
    payAnHour: touched.payAnHour ? n.payAnHour : null, perHour: touched.perHour ? n.perHour : null };
}

/** True while a shown number is still the example's: people, hours a week or pay. An empty pace is no example. */
export const showsExampleNumbers = (touched: Readonly<Record<keyof EstimateNumbers, boolean>>): boolean =>
  !touched.people || !touched.weekHours || !touched.payAnHour;

/** A number the maths can use: finite and above zero; anything else is a missing number. */
const usable = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Hours a month from hours a week: × 52 ÷ 12. */
export const hoursAMonth = (weekHours: number): number => weekHours * 52 / 12;

/** What the job costs the site a month now: people × hours a month × pay an hour; null when a number is missing. */
export function todayAMonth(n: EstimateNumbers): number | null {
  return usable(n.people) && usable(n.weekHours) && usable(n.payAnHour) ? n.people * hoursAMonth(n.weekHours) * n.payAnHour : null;
}

/**
 * What the manager's own figures bound, in one visible sentence. Staff hours are
 * people × weekly hours each. Monthly wages use the same 52/12 factor as the
 * calculator. Nothing is assumed: a missing figure removes its clause, and
 * unknown retention never becomes savings or zero.
 */
export function jobStakes(o: { people?: number | null; after?: number | null; weekHours?: number | null; dailyHours?: number | null; pay?: number | null;
  payroll: "unchanged" | "partial" | "unknown"; costGoal?: boolean;
  /** The goal is more output or better quality, so hours on the job are scale, never the benefit. */
  gainGoal?: boolean;
  /** The manager's own ceiling for robot service, in dollars per robot hour. Never a quote. */
  serviceAnHour?: number | null }): string | null {
  const count = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const hours = (n: number) => count(n) + (n === 1 ? " staff hour" : " staff hours");
  if (!usable(o.people)) return null;
  if (!usable(o.weekHours)) {
    // A daily duration without a weekly schedule bounds each day only.
    return usable(o.dailyHours)
      ? `This job takes up to ${hours(o.people * o.dailyHours)} on each day it runs. That is the most time a robot could free on those days, before setup and exceptions.`
      : null;
  }
  const week = o.people * o.weekHours;
  const wages = todayAMonth({ people: o.people, weekHours: o.weekHours, payAnHour: o.pay ?? null, perHour: null });
  const cost = wages === null ? "" : ` (${usd(wages)} a month in wages today)`;
  if (o.payroll === "unchanged") {
    // People who stay at the station keep their hours there. An unstated
    // later crew is never assumed to be zero.
    const staying = usable(o.after) && o.after < o.people ? o.after : 0;
    const moved = staying
      ? ` With ${staying} staying at the station, at most ${hours((o.people - staying) * o.weekHours)} a week could move to other work, before setup and exceptions.`
      : ` That is the most time that could move to other work, before setup and exceptions${o.people > 1 ? ", and less if someone stays at the station" : ""}.`;
    return `This job takes ${hours(week)} a week${cost}.${moved} Pay stays the same, so wage savings are ${usd(0)}.`;
  }
  if (o.payroll === "partial")
    return `This job takes ${hours(week)} a week${cost}. Only the paid hours that actually go away count as savings.`;
  if (o.gainGoal) return `This job takes ${hours(week)} a week${cost}. That is the labor on the job today, not a saving.`;
  // One person and one robot hour for each paid hour is the only comparison
  // that needs no guess about robot count. Every other case stays open.
  const margin = o.costGoal && wages !== null && o.people === 1 && usable(o.serviceAnHour) && usable(o.pay)
    ? o.serviceAnHour >= o.pay
      ? ` At your limit of ${usdCents(o.serviceAnHour)} a robot hour, one robot running the same hours would cost at least as much as the ${usdCents(o.pay)} an hour you pay now.`
      : ` If one robot ran the same ${count(o.weekHours)} hours at your limit of ${usdCents(o.serviceAnHour)} an hour and all of those paid hours went away, the most left over would be ${usd((o.pay - o.serviceAnHour) * hoursAMonth(o.weekHours))} a month, before setup.`
    : "";
  return o.costGoal && wages !== null
    ? `This job takes ${hours(week)} a week${cost}. That is the most a robot could save, and only if those paid hours actually go away.${margin}`
    : `This job takes ${hours(week)} a week${cost}. That is the most time a robot could free, before setup and exceptions.`;
}

/** A team target as an average interval per finished unit. Never a robot cycle time. */
export function paceMeaning(perHour: number | null | undefined, unit?: string): string | null {
  if (!usable(perHour)) return null;
  const seconds = 3600 / perHour;
  const every = seconds >= 120 ? (seconds / 60).toLocaleString("en-US", { maximumSignificantDigits: 3 }) + " minutes"
    : seconds.toLocaleString("en-US", { maximumSignificantDigits: 3 }) + (seconds === 1 ? " second" : " seconds");
  return `Your goal of ${perHour.toLocaleString("en-US", { maximumFractionDigits: 1 })} ${unit ?? "units"} an hour means one finished every ${every} on average, including stops.`;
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
