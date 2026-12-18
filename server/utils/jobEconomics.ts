import { z } from "zod";
import type { JobBasis } from "../../client/src/lib/jobAdvice";
import { parseJobNumbers } from "../../client/src/lib/jobNumbers";

// The model assigns roles to short spans. Only the customer's monetary
// literals supply prices and pay. Unknowns replace preview assumptions.
const excerpt = z.string().nullable();
const workers = z.strictObject({ quote: z.string(), count: z.number().int() }).nullable();
export const basisSchema = z.strictObject({
  crewNow: workers, crewAfter: workers, weeklyHours: excerpt, shiftHours: excerpt, shiftsPerWeek: excerpt,
  hourlyWage: excerpt, hourlyLimit: excerpt, itemLimit: excerpt, installationLimit: excerpt,
  payroll: z.enum(["unchanged", "partial", "unknown"]),
});

const spelled = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
function amount(task: string, source: string | null, role?: "hour" | "item" | "setup") {
  const quote = source?.trim().toLowerCase() ?? "";
  if (!quote || quote.length > 150) return;
  const tokens = [...quote.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?|\.\d+|[a-z]+/g)];
  const numbers = tokens.filter(m => /^[.\d]/.test(m[0]) || (!role && spelled.includes(m[0])));
  if (numbers.length !== 1) return;
  const [token] = numbers;
  const literal = token[0];
  const value = spelled.includes(literal) ? spelled.indexOf(literal) : Number(literal.replace(/,/g, ""));
  if (!(value > 0 && value <= 1_000_000)) return;
  // A short excerpt must not turn $120 into 20, 1,500 into 1 or 0.45 into 45.
  for (let at = task.indexOf(quote); at >= 0; at = task.indexOf(quote, at + 1)) {
    const start = at + token.index!;
    const before = task.slice(Math.max(0, start - 24), start);
    const after = task.slice(start + literal.length, start + literal.length + 28);
    if (/(?:[\d.]|\d,|[-−]\s*\$?|\d\s*[-–]\s*\$?)$/.test(before) || /^(?:\d|[.,]\d|[km]\b|%|\s*[-–]\s*\$?\d)/.test(after)) continue;
    if (spelled.includes(literal) && (/[a-z-]$/.test(before) || /^[a-z]/.test(after))) continue;
    const currency = /(?:\$|\busd)\s*$/.test(before) || /^\s*(?:dollars?|usd)\b/.test(after);
    // Reject conflicting units even if the model selected the right digits.
    if (role && /^\s*(?:\/|per |an? |each )\s*(?:shift|day|week|month|year)\b/i.test(after)) continue;
    if (role === "hour" && /^\s*(?:\/|per |an? |each )\s*(?:item|unit|piece)\b/.test(after)) continue;
    if (role && role !== "hour" && /^\s*(?:\/|per |an? |each )\s*(?:robot )?(?:h|hr|hour)\b/.test(after)) continue;
    if (role ? !currency && !/^\s*(?:\/|per |an? )\s*(?:h|hr|hour|item|unit)\b/.test(after) : currency) continue;
    return value;
  }
}

export function readBasis(task: string, raw: unknown, retained: string | null): JobBasis | undefined {
  const b = basisSchema.safeParse(raw).data;
  if (!b) return;
  const text = task.toLowerCase();
  // Headcount can be expressed without a numeric literal. The model resolves
  // natural language, but an explicit numeral always has to agree.
  const crew = (entry: z.infer<typeof workers>) => {
    if (!entry || !parseJobNumbers({ people: entry.count }).ok) return;
    const quote = entry.quote.trim().toLowerCase();
    if (!quote || quote.length > 150 || !text.includes(quote) || /[$%]/.test(quote)) return;
    const literal = amount(text, quote);
    if (literal !== undefined) return literal === entry.count ? literal : undefined;
    if (!/\d/.test(quote) && /[a-z]/.test(quote)) return entry.count;
  };
  const hours = amount(text, b.shiftHours);
  const shifts = amount(text, b.shiftsPerWeek);
  const shiftHours = hours && hours <= 24 ? hours : undefined;
  const schedule = shiftHours && shifts && Number.isInteger(shifts) ? shiftHours * shifts : undefined;
  const explicit = amount(text, b.weeklyHours);
  const weekHours = explicit && schedule && explicit !== schedule ? undefined : explicit ?? schedule;
  const wage = amount(text, b.hourlyWage, "hour");
  const hour = amount(text, b.hourlyLimit, "hour");
  const item = amount(text, b.itemLimit, "item");
  const limit = hour ?? item;
  const maximum = limit && limit >= 0.0001 && !(hour && item)
    ? { unit: hour ? "usd_robot_hour" as const : "usd_item" as const, value: limit } : undefined;
  const installation = amount(text, b.installationLimit, "setup");
  return { people: crew(b.crewNow), after: crew(b.crewAfter), shiftHours,
    weekHours: parseJobNumbers({ weekHours }).ok ? weekHours : undefined,
    pay: wage && wage <= 10_000 ? wage : undefined, maximum,
    setupMaximum: installation && installation >= 0.0001 ? installation : undefined,
    payroll: retained ? b.payroll : "unknown" };
}
