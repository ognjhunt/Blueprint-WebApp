/**
 * A deployment company's job preferences (the "first yes" design, section 4, 2026-12-14): which jobs it wants to hear
 * about, told to us apart from a published deployment offer. A newly approved person often knows the jobs they want but
 * may not publish commercial terms; telling us what to send is its own thing.
 *
 * Private: stored on the company's own account record (`users/{uid}.jobPreferences`, beside its email choices) and read
 * only by that account and Blueprint. No site, no other company and no public page reads them. Every row is optional.
 *
 * A job matches unless a stated preference rules it out; an answer the site has not given never rules a job out. Kinds,
 * states and the heaviest item are the offer's own rules (`pilotOfferFit`), read with the preferences shaped as an
 * offer's limits.
 */
import { z } from "zod";
import { pilotOfferFit, type PilotFitJob } from "./pilotOfferFit";
import { PILOT_MAX_KG_MAX, PILOT_MAX_KG_MIN, PILOT_OFFER_JOB_TYPES, US_STATE_CODES, type PilotOfferBody } from "./pilotOffers";
import { COMPANY_START_WINDOWS } from "./companyResponses";

/** The most hours a week can hold. */
export const JOB_PREFERENCES_MAX_HOURS = 168;

const unique = <T,>(list: readonly T[]) => new Set(list).size === list.length;

/** What a company sends: each row optional, each checked as the offer's limits are; anything else is refused. */
export const jobPreferencesInputSchema = z.object({
  kinds: z.array(z.enum(PILOT_OFFER_JOB_TYPES)).min(1).max(PILOT_OFFER_JOB_TYPES.length).refine(unique).optional(),
  states: z.union([z.literal("all_us"),
    z.array(z.string().refine(code => US_STATE_CODES.includes(code))).min(1).max(US_STATE_CODES.length).refine(unique)]).optional(),
  minHoursPerWeek: z.number().int().min(1).max(JOB_PREFERENCES_MAX_HOURS).optional(),
  /** The heaviest item, in kg, as an offer stores it (`limits.maxKg`), within the offer's own bounds. */
  maxKg: z.number().finite().min(PILOT_MAX_KG_MIN).max(PILOT_MAX_KG_MAX).optional(),
  earliestStart: z.enum(COMPANY_START_WINDOWS).optional(),
}).strict();
export type JobPreferencesInput = z.infer<typeof jobPreferencesInputSchema>;
export type JobPreferences = JobPreferencesInput & { updatedAtIso: string };

/** A stored record read back: well formed, or null and never used. */
export function savedJobPreferences(value: unknown): JobPreferences | null {
  if (!value || typeof value !== "object") return null;
  const { updatedAtIso, ...input } = value as Record<string, unknown>;
  const parsed = jobPreferencesInputSchema.safeParse(input);
  if (!parsed.success || typeof updatedAtIso !== "string" || !Number.isFinite(Date.parse(updatedAtIso))) return null;
  return { ...parsed.data, updatedAtIso };
}

/** Whether any row is stated. Saved preferences with none rule nothing out, as no preferences do. */
export function jobPreferencesStated(preferences: JobPreferencesInput | null | undefined): boolean {
  return Boolean(preferences && (preferences.kinds || preferences.states || preferences.minHoursPerWeek !== undefined
    || preferences.maxKg !== undefined || preferences.earliestStart));
}

/**
 * The site's hours-a-week answer, as stored (`hoursPerWeek`), and the top of each band; `over_80` has none. "Not sure"
 * and anything else have no top and never rule a job out.
 */
export const HOURS_PER_WEEK_TOP: Readonly<Record<string, number | null>> = {
  under_10: 10, "10_to_20": 20, "20_to_40": 40, "40_to_80": 80, over_80: null,
};
/** The site's timing answers that want a start within three months. */
const STARTS_WITHIN_THREE_MONTHS = ["asap", "3_months"];

/** The job as the match reads it: the offer fit's own job, and the site's hours-a-week answer as stored (null: none). */
export type PreferenceJob = PilotFitJob & { hoursPerWeek?: string | null };

/** The preferences as the offer's limits, so kinds, states and weight are read by the offer's own rule. */
function asOfferBody(preferences: JobPreferencesInput): PilotOfferBody {
  return {
    kinds: preferences.kinds ?? [...PILOT_OFFER_JOB_TYPES],
    limits: { maxKg: preferences.maxKg ?? null, maxSide: null, minHours: null, states: preferences.states ?? "all_us" },
    // Not read by the fit; an offer body needs them.
    terms: { weeks: 1, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  };
}

/** Whether a job matches the company's job preferences: yes unless a stated preference rules it out. */
export function jobMatchesPreferences(preferences: JobPreferencesInput | null | undefined, job: PreferenceJob): boolean {
  if (!preferences) return true;
  // Kinds, states and the heaviest item: the offer's rule. No robots are listed, so the site's robot answer is never read.
  if (!pilotOfferFit(asOfferBody(preferences), job, []).fits) return false;
  // Minimum workload: out only when the top of the site's hours-a-week band is under it.
  if (preferences.minHoursPerWeek !== undefined && typeof job.hoursPerWeek === "string") {
    const top = HOURS_PER_WEEK_TOP[job.hoursPerWeek];
    if (typeof top === "number" && top < preferences.minHoursPerWeek) return false;
  }
  // When it can start: only "over three months" rules out a site that wants to start now or within three months.
  if (preferences.earliestStart === "over_three_months" && STARTS_WITHIN_THREE_MONTHS.includes(String(job.facts?.timing ?? "")))
    return false;
  return true;
}

/* ------------------------------------------------------------------ words */

export const JOB_PREFERENCES_HEADING = "What jobs should we send you?";
export const JOB_PREFERENCES_SETTINGS_HEADING = "Job preferences";
export const JOB_PREFERENCES_LEAD = "Only you and Blueprint see these. Leave any row empty.";
export const JOB_PREFERENCES_ROWS = {
  kinds: "Jobs you take", states: "Where you deploy", hours: "Minimum workload", weight: "Item limits", start: "When you can start",
} as const;
export const JOB_PREFERENCES_ALL_STATES = "All U.S. states";
export const JOB_PREFERENCES_HOURS_LABEL = "Hours a week, at least";
export const JOB_PREFERENCES_WEIGHT_LABEL = "Heaviest item you handle";
export const JOB_PREFERENCES_ANY = "Any";
export const JOB_PREFERENCES_SAVE = "Save";
export const JOB_PREFERENCES_SKIP = "Skip";
export const JOB_PREFERENCES_CLEAR = "Clear job preferences";
export const JOB_PREFERENCES_SAVED = "Saved. New-job emails now follow your job preferences.";
/** Where Settings keeps them: the card and the home point here. */
export const JOB_PREFERENCES_PATH = "/settings#job-preferences";
