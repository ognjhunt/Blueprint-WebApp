import { z } from "zod";

const count = z.number().int().min(0).max(10_000_000);
const minutes = z.number().int().min(0).max(1440);
const week = z.number().int().min(0).max(10_080);

/**
 * A participant's summary, never a sensor reading or proof of payment. Accepted excludes fully manual
 * completions. Assistance and downtime can overlap. Missing optional measurements are unknown, never zero.
 */
export const shiftFields = z.object({
  minutes: minutes.min(1),
  accepted: count,
  rejects: count.optional(),
  manual: count.optional(),
  unit: z.enum(["order", "item", "box", "piece", "pallet", "part", "tray", "load", "package", "carton",
    "crate", "case", "tote", "bottle", "bag", "towel", "tile", "shipment", "pick", "other"]).optional(),
  assistanceMinutes: minutes.optional(),
  downtimeMinutes: minutes.optional(),
  interventions: count.optional(),
  setupMinutes: week.optional(),
  prepMinutes: week.optional(),
  crewMinutes: z.number().int().min(0).max(144_000).optional(),
  crew: z.number().int().min(1).max(100).optional(),
  testUnits: count.optional(),
  testPassed: count.optional(),
  repeat: z.enum(["yes", "no"]).optional(),
  paid: z.enum(["yes", "no", "free"]).optional(),
  service: z.enum(["none", "remote", "onsite"]).optional(),
  proof: z.enum(["manual", "site_record", "operator_log", "both_records"]).optional(),
}).strict();

export const shiftFactsSchema = shiftFields
  .refine(f => (f.assistanceMinutes ?? 0) <= f.minutes, "Assistance cannot exceed the shift length.")
  .refine(f => (f.downtimeMinutes ?? 0) <= f.minutes, "Downtime cannot exceed the shift length.")
  .refine(f => f.testPassed === undefined || (f.testUnits !== undefined && f.testPassed <= f.testUnits),
    "Enter how many units you tested. The number that passed cannot exceed that total.");

export type ShiftFacts = z.infer<typeof shiftFactsSchema>;

export function shiftFactsError(value: unknown): string | null {
  const parsed = shiftFactsSchema.safeParse(value);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  return issue.code === "custom" ? issue.message : "Check that counts and minutes are whole numbers within the allowed range.";
}

type ShiftKey = { termsVersion: number; date: string; shift: number; revision: number };
export type ShiftPress = ShiftKey & ({ action: "report"; facts: ShiftFacts } | { action: "confirm" | "dispute" });
export type ShiftRecord = ShiftKey & {
  facts: ShiftFacts;
  by: "site" | "company";
  atIso: string;
  status: "reported" | "confirmed" | "disputed";
  reviewedAtIso?: string;
};

export type ShiftSharing = { site: boolean; company: boolean };
export type ShiftPermissionPress = { action: "allow" | "revoke"; termsVersion: number; statementVersion: string };
export const SHIFT_SHARING_STATEMENT_VERSION = "deployment_shifts.1";
export const SHIFT_SHARING_STATEMENT = "I agree to share shift totals, setup, checks, service and payment status for these terms with the other party and Fullshift. Fullshift can use the totals in private reports to improve matching. No footage, costs or public listing. Either of us can turn sharing off and clear the summaries. Summaries expire 365 days after the job closes or the contract ends, whichever comes first, and within 730 days of the last shift update.";
