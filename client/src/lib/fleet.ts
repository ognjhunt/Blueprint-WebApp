import { z } from "zod";
import { watchFacts } from "./stationWatch";

const count = z.number().int().min(0).max(10_000_000);
const categories = ["grip", "placement", "vision", "material", "equipment", "other", "unknown"] as const;
export const shiftReport = z.object({
  day: z.string().date(),
  hours: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(1).max(1560),
  delivered: count, failed: count, pending: count,
  coverage: z.object({ assigned: count, accepted: count, rejected: count, unresolved: count, missing: count, unexpected: count }).strict().nullable().optional(),
  causes: z.object(Object.fromEntries(categories.map(key => [key, count.optional()]))).strict(),
  operations: z.object({ seconds: count, fault: count, intervention: count }).strict().nullable(),
  checks: z.object({ "set up": z.boolean(), "arm check": z.boolean(), rehearsal: z.boolean(), "bad case": z.boolean() }).strict().nullable(),
  checked: z.string().datetime({ offset: true }).max(35).nullable(),
}).strict().refine(r => (r.checks === null) === (r.checked === null)
  && (!r.coverage || (r.coverage.assigned === r.coverage.accepted + r.coverage.rejected + r.coverage.missing + r.coverage.unresolved
      && r.coverage.accepted <= r.delivered && r.coverage.rejected <= r.failed
      && r.coverage.assigned - r.coverage.missing + r.coverage.unexpected <= r.delivered + r.failed + r.pending))
  && (r.operations?.seconds ?? 0) <= r.minutes * 60
  && Object.values(r.causes).reduce<number>((sum, n) => sum + (n ?? 0), 0) === r.failed);

// Only the paired Fleet receives usage summaries. A job submission still uses shiftReport.
const total = z.number().int().nonnegative().safe();
const label = z.string().max(64).regex(/^(?!sk-|bearer )[\p{L}\p{N} _+.()/-]*$/iu).refine(v => v === v.trim());
export const fleetReport = shiftReport.safeExtend({
  controller_time: z.object({ human_s: count, offline_s: count.nullable() }).strict().optional(),
  ai_error: z.literal(true).optional(),
  ai: z.object({
    provider: label.refine(v => v.length > 0), model: label, tracked: count.min(1),
    calls: total, errors: total, cloud_calls: total, cloud_attempts: count, elapsed_ms: total,
    micros: total.nullable(), human_s: count.nullable(), offline_s: count.nullable(),
    unassisted: count.nullable(),
  }).strict().nullish(),
  watch: watchFacts.optional(),
}).refine(r => {
  const t = r.controller_time, a = r.ai;
  const attempts = r.delivered + r.failed + r.pending;
  if (t && (!r.operations || t.human_s > r.minutes * 60 || (t.offline_s ?? 0) > r.operations.seconds)) return false;
  if (!a) return true;
  return !r.ai_error && a.tracked <= attempts && a.errors <= a.calls && a.cloud_calls <= a.calls
    && a.cloud_attempts <= Math.min(a.tracked, a.cloud_calls) && !!a.cloud_attempts === !!a.cloud_calls
    && (!a.elapsed_ms || a.calls > 0) && Math.max(a.human_s ?? 0, a.offline_s ?? 0) <= r.minutes * 60
    && (a.unassisted === null || (a.tracked === attempts && a.human_s !== null && a.unassisted <= (r.coverage?.accepted ?? 0)));
});

export type FleetReport = z.infer<typeof fleetReport>;
