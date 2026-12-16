/**
 * The numbers a site typed for its estimate that go with its job when it posts (owner, 2026-12-16): people on the job,
 * hours a week and how many times an hour the job is done, stored on the job's record under `job_numbers`. Never the
 * pay: pay an hour stays in the browser (`describedJob.ts`), and a body that carries any other key, pay included, is
 * refused whole. Each number also reads as the job-fact band a company's filters and the offer fit already use
 * (`jobNumberBands`), with the same edges as `HOURS_PER_WEEK_TOP` (`jobPreferences.ts`) and `rateBandOf` (`pilotOfferFit.ts`).
 */
import type { JobFacts } from "./jobFacts";

export const JOB_NUMBERS_FIELD = "job_numbers";

export interface JobNumbers { people?: number; weekHours?: number; perHour?: number }

export const JOB_NUMBER_BOUNDS = Object.freeze({
  people: { min: 1, max: 1_000 }, weekHours: { min: 1, max: 168 }, perHour: { min: 0.1, max: 100_000 },
} as const);
const JOB_NUMBER_KEYS = ["people", "weekHours", "perHour"] as const;

const inBounds = (value: unknown, key: keyof JobNumbers): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= JOB_NUMBER_BOUNDS[key].min && value <= JOB_NUMBER_BOUNDS[key].max;
const isNumberOf = (key: keyof JobNumbers, value: unknown): value is number => inBounds(value, key)
  && (key === "people" ? Number.isInteger(value) : key === "weekHours" ? Number.isInteger(value * 2) : true);

/**
 * Absent or null: no numbers. Otherwise a plain object with only `people` (a whole number, 1 to 1,000), `weekHours` (1 to
 * 168, halves allowed) and `perHour` (0.1 to 100,000), each optional; any other key, or a number out of bounds, refuses it.
 * The numbers come back in one key order.
 */
export function parseJobNumbers(value: unknown): { ok: true; numbers: JobNumbers } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, numbers: {} };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false };
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !(JOB_NUMBER_KEYS as readonly string[]).includes(key))) return { ok: false };
  const numbers: JobNumbers = {};
  for (const key of JOB_NUMBER_KEYS) {
    if (raw[key] === undefined) continue;
    if (!isNumberOf(key, raw[key])) return { ok: false };
    numbers[key] = raw[key] as number;
  }
  return { ok: true, numbers };
}

/** The numbers on a job's record, read defensively: `{}` when absent or malformed. */
export function jobNumbersOf(record: unknown): JobNumbers {
  if (!record || typeof record !== "object") return {};
  const parsed = parseJobNumbers((record as Record<string, unknown>)[JOB_NUMBERS_FIELD]);
  return parsed.ok ? parsed.numbers : {};
}

type NumberBands = Partial<Pick<JobFacts, "peopleOnJob" | "hoursPerWeek" | "perHour">>;

/** Each number as its job-fact band; a number not given gives no band. */
export function jobNumberBands(n: JobNumbers): NumberBands {
  const bands: NumberBands = {};
  if (isNumberOf("people", n.people)) {
    const people = n.people;
    bands.peopleOnJob = people === 1 ? "1" : people <= 3 ? "2_3" : people <= 10 ? "4_10" : "over_10";
  }
  if (isNumberOf("weekHours", n.weekHours)) {
    const hours = n.weekHours;
    bands.hoursPerWeek = hours < 10 ? "under_10" : hours < 20 ? "10_to_20" : hours <= 40 ? "20_to_40" : hours <= 80 ? "40_to_80" : "over_80";
  }
  if (isNumberOf("perHour", n.perHour)) {
    const perHour = n.perHour;
    bands.perHour = perHour < 60 ? "under_60" : perHour <= 300 ? "60_300" : "over_300";
  }
  return bands;
}
