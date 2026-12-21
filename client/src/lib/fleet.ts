import { z } from "zod";

const count = z.number().int().min(0).max(10_000_000);
const categories = ["grip", "placement", "vision", "material", "equipment", "other", "unknown"] as const;
export const shiftReport = z.object({
  day: z.string().date(),
  hours: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(1).max(1560),
  delivered: count, failed: count, pending: count,
  causes: z.object(Object.fromEntries(categories.map(key => [key, count.optional()]))).strict(),
  operations: z.object({ seconds: count, fault: count, intervention: count }).strict().nullable(),
  checks: z.object({ "set up": z.boolean(), "arm check": z.boolean(), rehearsal: z.boolean(), "bad case": z.boolean() }).strict().nullable(),
  checked: z.string().datetime({ offset: true }).max(35).nullable(),
}).strict().refine(r => (r.checks === null) === (r.checked === null)
  && (r.operations?.seconds ?? 0) <= r.minutes * 60
  && Object.values(r.causes).reduce<number>((sum, n) => sum + (n ?? 0), 0) === r.failed);

export type FleetReport = z.infer<typeof shiftReport>;
export type FleetStation = { id: string; name: string; reports: FleetReport[]; connected: boolean };
