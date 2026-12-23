import { adRegistry } from "./paidSource";
import type { Rates } from "./modelPrices";
import type { AdEntry, VisitOutcomes } from "../types/measurementReport";

export const creativeNames: Readonly<Record<string, string>> = Object.fromEntries(adRegistry.map(ad => [ad.id, ad.label]));
export function costMetrics(entry: AdEntry, { waitlistJoined, verified }: Pick<VisitOutcomes, "waitlistJoined" | "verified">, partial: boolean) {
  const dollars = entry.cents / 100;
  return {
    cpm: entry.impressions ? dollars * 1000 / entry.impressions : null,
    cpc: entry.clicks ? dollars / entry.clicks : null,
    ctr: entry.impressions && entry.clicks !== undefined ? entry.clicks / entry.impressions : null,
    perWaitlistSignup: !partial && waitlistJoined > 0 ? dollars / waitlistJoined : null,
    perVerified: !partial && verified > 0 ? dollars / verified : null,
  };
}
/** `written` is input stored in the provider's cache, which has its own rate. It and `cached` are part of `input`. */
export type ModelUsage = { model: string; attempts: number; metered: number; input: number; cached: number; written: number; output: number };
export type TaskMix = { ad: string; category: string; checks: number; failures: number; retries: number };
export type CheckUsage = { tasks?: TaskMix[] | null; staff?: number; p50Ms?: number; p95Ms?: number; attempts: number; failed: number; completed: number; slow: number;
  retries: number; videoPasses: number; truncated: boolean; models: ModelUsage[];
  /** Completed checks, leaving out the second pass a video adds to a check already counted; and those not marked as ours. */
  checks: number; visitorChecks: number;
  /** Video readings by model; null when they could not be read. */
  videos?: ModelUsage[] | null };
export function estimateCost(usage: ModelUsage, rates: Rates) {
  if (!usage.metered || Object.values(rates).some(rate => !Number.isFinite(rate) || rate < 0)) return null;
  return ((usage.input - usage.cached - usage.written) * rates.input + usage.cached * rates.cached + usage.written * rates.written
    + usage.output * rates.output) / 1000000;
}

/** A month's bills in cents, as staff enter them. Charges by the token are priced from the checks, never entered here. */
export const BILLS = { render: "Render", google: "Google Cloud, without Gemini", workspace: "Google Workspace", other: "Other" } as const;
export const billKeys = Object.keys(BILLS) as (keyof typeof BILLS)[];
export type MonthBill = { month: string; revision: number } & Record<keyof typeof BILLS, number>;
export type BillReport = {
  months: MonthBill[];
  /** The bills' share of this window in cents; null when no bill covers it. */
  share: number | null;
  /** Each month in the window and the month whose bill stands for it: an earlier one until its own is entered. */
  used: { month: string; from: string }[];
};
export const billTotal = (bill: MonthBill) => billKeys.reduce((sum, key) => sum + bill[key], 0);

/** Spread each month's bills evenly over its time, and take what falls inside [start, end). Months are UTC. */
export function billShare(months: MonthBill[], start: number, end: number): Pick<BillReport, "share" | "used"> {
  const used: BillReport["used"] = [];
  let share = 0;
  for (let at = start; at < end;) {
    const day = new Date(at);
    const first = Date.UTC(day.getUTCFullYear(), day.getUTCMonth()), next = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1);
    const month = new Date(first).toISOString().slice(0, 7);
    const bill = months.filter(row => row.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0];
    if (!bill) return { share: null, used: [] };
    share += billTotal(bill) * (Math.min(end, next) - at) / (next - first);
    used.push({ month, from: bill.month });
    at = next;
  }
  return { share, used };
}
