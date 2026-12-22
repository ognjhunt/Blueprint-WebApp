import { packingAd, shelfAd, stackingAd, towelAd } from "./paidSource";
import type { AdEntry } from "../types/measurementReport";

export const creativeNames: Readonly<Record<string, string>> = {
  [stackingAd]: "Case stacking",
  [packingAd]: "Packing boxes",
  [shelfAd]: "Shelf picking",
  [towelAd]: "Folding towels",
};
export function costMetrics(entry: AdEntry, verified: number, partial: boolean) {
  const dollars = entry.cents / 100;
  return {
    cpm: entry.impressions ? dollars * 1000 / entry.impressions : null,
    cpc: entry.clicks ? dollars / entry.clicks : null,
    ctr: entry.impressions && entry.clicks !== undefined ? entry.clicks / entry.impressions : null,
    perVerified: !partial && verified > 0 ? dollars / verified : null,
  };
}
export type ModelUsage = { model: string; attempts: number; metered: number; input: number; cached: number; output: number };
export type CheckUsage = { attempts: number; failed: number; completed: number; slow: number;
  retries: number; videoPasses: number; truncated: boolean; models: ModelUsage[] };
export function estimateCost(usage: ModelUsage, rates: { input: number; cached: number; output: number }) {
  if (!usage.metered || Object.values(rates).some(rate => !Number.isFinite(rate) || rate < 0)) return null;
  return ((usage.input - usage.cached) * rates.input + usage.cached * rates.cached + usage.output * rates.output) / 1000000;
}
