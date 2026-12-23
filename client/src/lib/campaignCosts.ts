import { adRegistry } from "./paidSource";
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
export type ModelUsage = { model: string; attempts: number; metered: number; input: number; cached: number; output: number };
export type TaskMix = { ad: string; category: string; checks: number; failures: number; retries: number };
export type CheckUsage = { tasks?: TaskMix[] | null; staff?: number; p50Ms?: number; p95Ms?: number; attempts: number; failed: number; completed: number; slow: number;
  retries: number; videoPasses: number; truncated: boolean; models: ModelUsage[] };
export function estimateCost(usage: ModelUsage, rates: { input: number; cached: number; output: number }) {
  if (!usage.metered || Object.values(rates).some(rate => !Number.isFinite(rate) || rate < 0)) return null;
  return ((usage.input - usage.cached) * rates.input + usage.cached * rates.cached + usage.output * rates.output) / 1000000;
}
