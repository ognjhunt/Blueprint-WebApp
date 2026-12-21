/**
 * A deployment company's job list (owner, 2026-12-16, the approved mockup): what a job is worth at the company's own
 * hourly rate, from the hours a week the site gave. Only the company sees it; it never sees what a site pays its staff
 * (pay an hour never leaves the site's browser).
 *
 * Numbers come from the list's read (`weekHours`, `weekHoursBand`, `ownHourly`); every amount is formatted here at run time
 * with `usd()` (hourly rates with their cents, `usdInWords`), so the list page's source holds no literal amount.
 */
import { usdInWords, usdRangeInWords } from "./companyResponses";
import { ownRateAMonth, usd } from "./jobEstimate";
import { HOURS_PER_WEEK_TOP } from "./jobPreferences";

/** Each hours-a-week band's lower end; the open-ended top band has none, and gives no figure. */
const HOURS_PER_WEEK_BOTTOM: Readonly<Record<string, number>> = { under_10: 0, "10_to_20": 10, "20_to_40": 20, "40_to_80": 40 };

export const OWN_RATE_NO_HOURS = "The site has not given its hours yet, so there is no figure.";
export const OWN_RATE_NOTE = "The monthly figure is your own offer's rate times the hours the site gave. Only you see it. "
  + "You never see what a site pays its staff.";
/** The card's tag when the site asked to meet the company and it has not answered (owner, 2026-12-16). */
export const ASKED_TO_MEET_YOU = "Asked to meet you";
export const AGREE_TO_MEET = "Agree to meet";
/**
 * Where the company's job page answers a site's request: the same `#your-response` an email's link lands on, where the
 * request banner (`PilotRequestBanner` in `CompanyJob.tsx`) holds the press and its sentence.
 */
export const OFFER_REQUEST_ANCHOR = "your-response";

const range = (low: number, high: number) => Math.round(low) === Math.round(high) ? usd(low) : `${usd(low)} to ${usd(high)}`;

/**
 * The card's line, or null for none: the company has no hourly rate on the offer that fits, or the site's band is the
 * open-ended top one.
 */
export function ownRateLine(card: { weekHours?: number; weekHoursBand?: string; ownHourly?: { low: number; high: number } }): string | null {
  const hourly = card.ownHourly;
  if (!hourly) return null;
  // The rate as the offer states it; only the monthly sums are rounded to whole dollars.
  const rate = usdRangeInWords({ lowUsd: hourly.low, highUsd: hourly.high });
  const head = `At your ${rate} an hour: about`;
  if (typeof card.weekHours === "number" && card.weekHours > 0) {
    const month = ownRateAMonth(hourly, card.weekHours);
    return `${head} ${range(month.low, month.high)} a month`;
  }
  const band = card.weekHoursBand;
  if (band && band in HOURS_PER_WEEK_TOP) {
    const top = HOURS_PER_WEEK_TOP[band];
    const bottom = HOURS_PER_WEEK_BOTTOM[band];
    if (top === null || bottom === undefined) return null;
    const most = ownRateAMonth(hourly, top).high;
    if (bottom === 0) return `At your ${rate} an hour: up to about ${usd(most)} a month`;
    return `${head} ${usd(ownRateAMonth(hourly, bottom).low)} to ${usd(most)} a month`;
  }
  return OWN_RATE_NO_HOURS;
}
