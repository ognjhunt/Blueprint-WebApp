/**
 * The company list's lines for a described job (owner, 2026-12-16: a company's rate shows once a person has described a
 * job of a kind the company takes; companies not on Fullshift yet are listed with their published terms).
 *
 * Words only, built from numbers at run time: every amount goes through `usd()` / `usdCents()` (`jobEstimate.ts`),
 * `usdInWords` (an hourly rate, with its cents) or the offer helpers (`pilotOffers.ts`), so no literal amount is in this source. Pay an hour is the person's own number, read
 * from this browser (`describedJob.ts`); it is used here only to work out today's figure and never leaves the page.
 * A company's rate is its own terms, not a quote; Fullshift does not check them.
 */
import { usdInWords } from "./companyResponses";
import type { DescribedJob } from "./describedJob";
import {
  hoursAMonth, itemNoun, offerAMonth, savingAMonth, savingInWords, showsExampleNumbers, todayAMonth, usd, usdCents, type EstimateNumbers,
} from "./jobEstimate";
import type { JobOfferRow } from "./jobOffers";
import {
  PILOT_HOURS_LIMIT_LABELS, PILOT_RATE_LIMIT_LABELS, PAYS_NOT_STATED, fleetLines, itemsPerHourLine, sitePaysInWords, sitePaysMoreLines, type OfferJobType, type PilotOfferTerms,
} from "./pilotOffers";
import type { NotJoinedCompany, NotJoinedRate } from "../data/companiesNotJoined";
import type { JobKindTodayKind } from "../data/jobKindToday";

/** Money as the list reads it: whole dollars, with cents only under ten dollars. */
export function money(n: number): string {
  return Math.abs(n) < 10 && !Number.isInteger(n) ? usdCents(n) : usd(n);
}
const range = (low: number, high: number) => Math.round(low) === Math.round(high) ? usd(low) : `${usd(low)} to ${usd(high)}`;
const usable = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** "1 person · 40 hours a week · $25 an hour · 40 orders an hour"; a number not given is left out. */
export function describedNumbersLine(job: Pick<DescribedJob, "kind" | "numbers">): string {
  const { people, weekHours, payAnHour, perHour } = job.numbers;
  const noun = itemNoun(job.kind);
  return [
    usable(people) ? `${people.toLocaleString("en-US")} ${people === 1 ? "person" : "people"}` : null,
    usable(weekHours) ? `${weekHours.toLocaleString("en-US")} hours a week` : null,
    usable(payAnHour) ? `${usdInWords(payAnHour)} an hour` : null,
    usable(perHour) ? `${perHour.toLocaleString("en-US")} ${noun}s an hour` : null,
  ].filter(Boolean).join(" · ");
}

/**
 * True while people, hours a week or pay is still the example's: the post page's own rule (`showsExampleNumbers`, owner,
 * 2026-12-16), so the tag never goes after one changed number while the others are still the example's. A number read
 * from the job's words is the person's own.
 */
export const numbersAreExample = (job: Pick<DescribedJob, "touched">): boolean => showsExampleNumbers(job.touched);

/** "Today: $4,333 a month", or null when a number it needs is missing. */
export function todayLine(numbers: EstimateNumbers): string | null {
  const today = todayAMonth(numbers);
  return today === null ? null : `${usd(today)} a month`;
}

/**
 * A company's rate in words, as its offer states it: a figure ("$0.46 per item"), each robot's own rates, Free when the
 * company chose that, else "Determined after reviewing the job". A set-up amount follows.
 */
export function offerRateWords(terms: PilotOfferTerms): string {
  const pays = terms.sitePays;
  const setUp = sitePaysMoreLines(pays);
  let words: string;
  if (pays.kind === "nothing") words = "Free";
  else if (pays.kind === "by_robot") {
    const rated = fleetLines(terms).filter(line => line.rates);
    words = rated.length === 0 ? PAYS_NOT_STATED
      : rated.length === 1 ? rated[0].rates!
        : rated.map(line => `${line.title}: ${line.rates}`).join("; ");
  } else words = sitePaysInWords(pays) ?? PAYS_NOT_STATED;
  return [words, ...setUp].join(" · ");
}

export interface CardRateLines {
  rate: string;
  pace: string | null;
  /** What the offer comes to for this job, or why there is no figure. */
  figure: string;
  tone: "saves" | "costs" | "mixed" | "none";
  /** "2 past deployments of this kind", when there are any (the customer's confirmation was dropped for now, owner 2026-12-16). */
  past: string | null;
}

/**
 * The robot's pace on its own line, so it never reads as a second rate: "Does up to 45 orders an hour" with the described
 * job's noun, else "Does up to 45 an hour"; null when the offer does not state it.
 */
export function paceLine(terms: Pick<PilotOfferTerms, "itemsPerHour">, kind: OfferJobType | null): string | null {
  if (!itemsPerHourLine(terms)) return null;
  const noun = itemNoun(kind);
  return `Does up to ${terms.itemsPerHour!.toLocaleString("en-US")}${noun === "time" ? "" : ` ${noun}s`} an hour`;
}

/** Only compare equivalent output. A per-item price can illustrate a volume even without a robot count. */
export function comparison(row: JobOfferRow, numbers: EstimateNumbers) {
  const { terms, limits } = row.offer;
  const notes: string[] = [];
  const pace = numbers.perHour;
  const tooSmall = limits.minRate && usable(pace) && (limits.minRate === "60_300" ? pace < 60 : pace <= 300);
  if (limits.minRate) notes.push(`Minimum volume: ${PILOT_RATE_LIMIT_LABELS[limits.minRate]}.`);
  if (limits.minHours) notes.push(`Requires ${PILOT_HOURS_LIMIT_LABELS[limits.minHours]}.`);
  for (const robot of fleetLines(terms)) if (robot.minimum) notes.push(`${robot.title} · ${robot.minimum}.`);
  if (terms.fleet?.some(robot => robot.runs?.includes("operator"))) notes.push("An on-site operator is needed. Check who supplies them.");
  const help = terms.siteProvides.includes("a_person");
  if (help) notes.push("You provide a person to help. Their cost is unknown.");
  if (tooSmall) notes.push("Below this offer’s minimum volume.");
  if (!usable(pace)) notes.push("Enter your pace to compare costs.");
  else if (!terms.itemsPerHour) notes.push("Output unknown. Any per-item example assumes your full volume.");
  const figure = !tooSmall && usable(pace) && (terms.itemsPerHour || terms.sitePays.kind === "per_item")
    ? offerAMonth(terms, numbers) : null;
  const saving = help || !terms.itemsPerHour ? null : savingAMonth(todayAMonth(numbers), figure);
  return { figure, saving, note: notes.join(" ") };
}

/** The lines a card shows for a described job whose kind the company's offer takes. */
export function cardRateLines(row: JobOfferRow, numbers: EstimateNumbers, kind: OfferJobType | null = null): CardRateLines {
  const terms = row.offer.terms;
  const { figure, saving, note } = comparison(row, numbers);
  let line: string, tone: CardRateLines["tone"];
  if (saving) { const said = savingInWords(saving); line = `${said.words} for your job`; tone = said.tone; }
  else if (figure) {
    line = `${range(figure.low, figure.high)} a month if it can keep up`;
    tone = "none";
  }
  else {
    const noRate = terms.sitePays.kind === "after_review" || (terms.sitePays.kind === "by_robot" && !fleetLines(terms).some(robot => robot.rates));
    line = noRate ? "No rate yet" : "No monthly figure for your job"; tone = "none";
  }
  const past = row.pastWorkOfKind > 0
    ? `${row.pastWorkOfKind} past ${row.pastWorkOfKind === 1 ? "deployment" : "deployments"} of this kind`
    : null;
  return { rate: [offerRateWords(terms), terms.sitePays.kind === "after_review" ? "" : note].filter(Boolean).join(" · "), pace: paceLine(terms, kind), figure: line, tone, past };
}

/**
 * What a company not on Fullshift says, for the kind of job being looked at: its own-site line for that kind, else its
 * general line. The company list and the post page both show this one line.
 */
export function notJoinedSays(company: Pick<NotJoinedCompany, "says" | "saysByKind">, kind: OfferJobType | null): string {
  return (kind && kind !== "other" ? company.saysByKind[kind] : undefined) ?? company.says;
}

/**
 * A not-joined company's published rate, only for a described job of a kind the company takes (owner, 2026-12-16: a rate
 * shows once a person has described a job of a kind the company takes); null otherwise.
 */
export function notJoinedShownRate(company: Pick<NotJoinedCompany, "kinds" | "rate">, describedKind: OfferJobType | null | undefined): NotJoinedRate | null {
  if (!company.rate || !describedKind || describedKind === "other") return null;
  return company.kinds.includes(describedKind as JobKindTodayKind) ? company.rate : null;
}

/** A not-joined company's published rate: "$14 to $18 an hour · at least 80 hours a month · $10,000 set-up once". */
export function notJoinedRateWords(rate: NotJoinedRate): string {
  const amount = rate.unit === "hour" ? usdInWords : money;
  return [
    `${amount(rate.low) === amount(rate.high) ? amount(rate.low) : `${amount(rate.low)} to ${amount(rate.high)}`} ${rate.unit === "hour" ? "an hour" : "a month"}`,
    rate.minHoursAMonth ? `at least ${rate.minHoursAMonth.toLocaleString("en-US")} hours a month` : null,
    rate.setUp ? `${usd(rate.setUp)} set-up once` : null,
  ].filter(Boolean).join(" · ");
}

/**
 * What that published rate comes to a month for the described job, for one robot (no pace is published), counting at
 * least the company's minimum hours; null when the job's hours a week are not known for an hourly rate.
 */
export function notJoinedMonthly(rate: NotJoinedRate, numbers: Pick<EstimateNumbers, "weekHours">): string | null {
  if (rate.unit === "month") return `${range(rate.low, rate.high)} a month for your job`;
  if (!usable(numbers.weekHours)) return null;
  const hours = Math.max(hoursAMonth(numbers.weekHours), rate.minHoursAMonth ?? 0);
  return `About ${range(rate.low * hours, rate.high * hours)} a month for your job`;
}
