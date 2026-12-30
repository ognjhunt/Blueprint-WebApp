import { z } from "zod";

// Exact categorical declarations and interests; never verified performance.
export const targetingDimensions = ["roles", "regions", "industries", "embodiments", "policyCategories", "taskFamilies", "capabilities"] as const;
export type TargetingDimension = typeof targetingDimensions[number];
const categories = z.array(z.string().trim().min(1).max(80)).max(30);
export const targetingCategoriesSchema = z.object({
  roles: categories.optional(), regions: categories.optional(), industries: categories.optional(),
  embodiments: categories.optional(), policyCategories: categories.optional(),
  taskFamilies: categories.optional(), capabilities: categories.optional(),
}).strict();
export type TargetingCategories = z.infer<typeof targetingCategoriesSchema>;
// The two email switches. Targeting fields stored on older records (interests, categories, requirements) had no screen
// and no effect; they are dropped when read, never sent back.
export const updatePreferencesInputSchema = z.object({
  newsletter: z.boolean(), newJobAlerts: z.boolean(),
  /**
   * Which new jobs a deployment company is emailed about (owner-approved, 2026-11-30; finding C-18): every new job (the
   * default, as before), or only jobs that fit its published deployment offer on paper (`pilotOfferFit.ts`). A company
   * with no published offer gets every job, and is told why. Absent: every new job. `fits_preferences` (the "first yes"
   * design, 2026-12-14): only jobs that match the company's job preferences (`jobPreferences.ts`), chosen for it when it
   * saves them from Find jobs; with none saved it gets every job, and is told why.
   */
  jobEmailJobs: z.enum(["every", "fits_offer", "fits_preferences"]).optional(),
  /** One email a day listing the day's new jobs instead of one email per job (`server/utils/jobDigest.ts`). Absent: off. */
  jobEmailDigest: z.boolean().optional(),
});
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesInputSchema>;
/**
 * v1: one box bundled job emails with Fullshift updates, off unless ticked. v2 (owner, 2026-11-20): job emails are on
 * for every approved deployment company and the one box is Fullshift updates only; Settings holds both switches.
 * v3 (launch copy, owner approval in the consent pull request): the sign-up box says the same words as the application's,
 * the new-job fact sits on its own line above it, and the Settings switch reads "Email me about each new job".
 */
// v4 changes only the name on the newsletter switch. Saved selections keep their original version.
export const UPDATE_PREFERENCES_VERSIONS = ["optional-updates-v1", "optional-updates-v2", "optional-updates-v3", "optional-updates-v4"] as const;
export const CURRENT_UPDATE_PREFERENCES_VERSION = "optional-updates-v4" as const;
export type UpdatePreferences = UpdatePreferencesInput & {
  source: "signup" | "application" | "settings";
  updatedAtIso: string;
  version: typeof UPDATE_PREFERENCES_VERSIONS[number];
};
// These fields are included in the owner's existing public-card approval.
// Missing values stay unknown, particularly rights and retention.
export const listingTargetingSchema = z.object({
  categories: targetingCategoriesSchema.default({}),
  requiredRecipient: targetingCategoriesSchema.default({}),
  retentionDays: z.number().int().min(0).max(36500).optional(),
  trainingUseAllowed: z.boolean().optional(), rightsScopes: categories.optional(),
}).strict();
export type ListingTargeting = z.infer<typeof listingTargetingSchema>;
