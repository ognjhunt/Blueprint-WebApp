import { z } from "zod";

export const evidence = [
  ["recurring", "Recurring task", 20], ["item", "Item", 15], ["workflow", "Workflow", 15],
  ["volume", "Frequency or volume", 20], ["exceptions", "Exceptions", 10],
  ["objective", "Objective", 10], ["state", "State", 10],
] as const;
export const stages = {
  unreviewed: "Unreviewed", credible: "Credible task", qualified: "Qualified opportunity",
  ready: "Match ready", excluded: "Exclude",
};
export const reasons = {
  unknown: "Needs more evidence", confirmed: "Supported by request", example: "Example",
  duplicate: "Duplicate", test: "Internal test", outside: "Outside scope",
};
export const responsibility = { unknown: "Unknown", confirmed: "Confirmed", no: "Not responsible" };
export const mechanisms = {
  unknown: "Still assessing", arm: "Robot arm at a station", mobile: "Arm on a mobile base",
  other: "Other adaptive physical robot", none: "Fixed automation, software or no clear robot task",
};
export const gains = {
  unknown: "Still assessing", pose: "Locate and grasp changing items", plan: "Choose the next action as the work changes",
  recovery: "Detect a failed step and recover", none: "No clear benefit from adaptation",
};
export const horizons = {
  unknown: "Insufficient evidence", now: "Plausible today or within 6 months",
  near: "Plausible in 6–18 months", later: "Beyond 18 months or blocked",
};
export const siteCode = /^FS-[0-9a-f]{16}$/;
// Ratings are staff judgments about a physical step, never a model prediction.
export const opportunityDecision = z.strictObject({
  evidence: z.array(z.enum(["recurring", "item", "workflow", "volume", "exceptions", "objective", "state"])).max(evidence.length),
  stage: z.enum(["unreviewed", "credible", "qualified", "ready", "excluded"]),
  reason: z.enum(["unknown", "confirmed", "example", "duplicate", "test", "outside"]),
  responsibility: z.enum(["unknown", "confirmed", "no"]),
  mechanism: z.enum(Object.keys(mechanisms) as [keyof typeof mechanisms, ...(keyof typeof mechanisms)[]]).optional(),
  gain: z.enum(Object.keys(gains) as [keyof typeof gains, ...(keyof typeof gains)[]]).optional(),
  horizon: z.enum(Object.keys(horizons) as [keyof typeof horizons, ...(keyof typeof horizons)[]]).optional(),
  constraintsChecked: z.boolean().optional(),
  facility: z.string().regex(siteCode).optional(),
}).refine(value => {
  const facts = new Set(value.evidence);
  if (facts.size !== value.evidence.length) return false;
  if (value.stage === "excluded") return !["unknown", "confirmed"].includes(value.reason);
  if (value.stage === "unreviewed") return value.reason === "unknown";
  if (!facts.has("recurring") || !facts.has("item")) return false;
  if (value.stage === "credible") return ["unknown", "confirmed"].includes(value.reason);
  if (!value.facility || !value.constraintsChecked || !value.mechanism || !value.gain ||
      ["none", "unknown"].includes(value.mechanism) || ["none", "unknown"].includes(value.gain) ||
      (value.horizon !== "now" && value.horizon !== "near")) return false;
  return value.reason === "confirmed" && value.responsibility === "confirmed" && facts.has("workflow") && facts.has("volume")
    && (value.stage !== "ready" || (facts.has("state") && facts.has("exceptions") && facts.has("objective")));
});
export type Decision = z.infer<typeof opportunityDecision>;
export type SavedDecision = Decision & { reviewedAt: number };
export function completeness(facts: Decision["evidence"]) {
  return evidence.reduce((sum, [key, , points]) => sum + (facts.includes(key) ? points : 0), 0);
}
