import { z } from "zod";
import { sameOutputUnit, type JobAdvice, type OutputTarget } from "../../client/src/lib/jobAdvice";
import { amount } from "./jobEconomics";

// Use only a stage the reviewer identifies as unavoidable and fixed. Supply
// operands as independent excerpts, never a model-computed rate. A single
// whole-line rate is already aggregate and must not be multiplied again.
export const capacitySchema = z.strictObject({
  period: z.enum(["second", "minute", "hour"]),
  duration: z.string().nullable(),
  parallel: z.string().nullable(),
  batch: z.string(),
  mode: z.enum(["line_rate", "fixed_cycle"]),
}).nullable();

const units = { second: /\b(?:seconds?|secs?)\b/, minute: /\b(?:minutes?|mins?)\b/, hour: /\b(?:hours?|hrs?|hourly)\b/ };
const seconds = { second: 1, minute: 60, hour: 3600 };

export function readCapacity(source: string, raw: unknown, target?: OutputTarget): JobAdvice["capacity"] {
  const stage = capacitySchema.safeParse(raw).data;
  if (!stage || !target?.unit) return;
  const text = source.toLowerCase();
  const { mode } = stage;
  // The time unit belongs to the quoted cycle or rate. Read it from that
  // excerpt when it names exactly one, so a reply that puts the goal's
  // period in this field cannot discard a sound, fully sourced stage.
  const timed = (mode === "line_rate" ? stage.batch : stage.duration ?? "").toLowerCase();
  const named = (Object.keys(units) as (keyof typeof units)[]).filter(unit => units[unit].test(timed));
  const period = named.length === 1 ? named[0] : stage.period;
  const batch = amount(text, stage.batch);
  if (!batch || !Number.isInteger(batch)) return;
  // Quantities with incompatible nouns (e.g. cases vs individual units)
  // cannot safely be converted without a stated packing ratio.
  const noun = target.unit.trim().split(" ").at(-1)!;
  if (!stage.batch.split(/[^a-z]+/i).some(token => sameOutputUnit(token, noun))) return;
  const rate = mode === "line_rate";
  if (rate && (stage.parallel || stage.duration)) return;
  const duration = rate ? 1 : amount(text, stage.duration);
  const parallel = rate ? 1 : amount(text, stage.parallel);
  if (!parallel || !Number.isInteger(parallel) || !duration ||
      !units[period].test((rate ? stage.batch : stage.duration ?? "").toLowerCase())) return;
  const quotes = [stage.parallel, stage.batch, stage.duration].filter((q): q is string => !!q);
  if (quotes.some(q => !source.includes(q))) return;
  return { parallel, batch, seconds: duration * seconds[period], quotes, mode };
}
