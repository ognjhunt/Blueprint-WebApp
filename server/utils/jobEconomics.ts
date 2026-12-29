import { z } from "zod";
import type { JobBasis } from "../../client/src/lib/jobAdvice";
import { parseJobNumbers } from "../../client/src/lib/jobNumbers";

// The model assigns roles to short spans. Only the customer's monetary
// literals supply prices and pay. Unknowns replace preview assumptions.
const excerpt = z.string().nullable();
const workers = z.strictObject({ quote: z.string(), count: z.number().int() }).nullable();
export const basisSchema = z.strictObject({
  crewNow: workers, crewAfter: workers, weeklyHours: excerpt, dailyHours: excerpt.optional(), daysPerWeek: excerpt.optional(), shiftHours: excerpt, shiftsPerWeek: excerpt,
  hourlyWage: excerpt, hourlyLimit: excerpt, itemLimit: excerpt, installationLimit: excerpt,
  payroll: z.enum(["unchanged", "partial", "unknown"]),
});

const spelled = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
// "Forty hours a week" is as common as "40". A ten followed by a unit ("forty-five") is not read.
const worded = new Map([...spelled.map((word, i) => [word, i] as const),
  ...["thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"].map((word, i) => [word, 30 + 10 * i] as const)]);
export function amount(task: string, source: string | null, role?: "hour" | "item" | "setup" | "month") {
  const quote = source?.trim().toLowerCase() ?? "";
  if (!quote || quote.length > 150) return;
  const tokens = [...quote.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?|\.\d+|[a-z]+/g)];
  const numbers = tokens.filter(m => /^[.\d]/.test(m[0]) || (!role && worded.has(m[0])));
  if (numbers.length !== 1) return;
  const [token] = numbers;
  const literal = token[0];
  const value = worded.get(literal) ?? Number(literal.replace(/,/g, ""));
  if (!(value > 0 && value <= 1_000_000)) return;
  // A short excerpt must not turn $120 into 20, 1,500 into 1 or 0.45 into 45.
  for (let at = task.indexOf(quote); at >= 0; at = task.indexOf(quote, at + 1)) {
    const start = at + token.index!;
    const before = task.slice(Math.max(0, start - 24), start);
    const after = task.slice(start + literal.length, start + literal.length + 28);
    if (/(?:[\d.]|\d,|[-−]\s*\$?|\d\s*[-–]\s*\$?)$/.test(before) || /^(?:\d|[.,]\d|%|\s*[-–]\s*\$?\d)/.test(after)) continue;
    if (worded.has(literal) && (/[a-z-]$/.test(before) || /^(?:[a-z]|[- ](?:one|two|three|four|five|six|seven|eight|nine)\b)/.test(after))) continue;
    const dollars = /(?:\$|\busd)\s*$/.test(before);
    const thousands = /^k\b/.test(after);
    const cents = /^\s*(?:cents?\b|¢)/.test(after);
    // Never let a truncated excerpt change the scale or turn money into output.
    if (thousands && ((role !== "setup" && role !== "month") || !dollars || !quote.includes(literal + "k"))) continue;
    if (cents && (dollars || !role || !/(?:cents?\b|¢)/.test(quote))) continue;
    if (/^(?:m\b|\s*(?:million|thousand)\b)/.test(after)) continue;
    const currency = dollars || cents || /^\s*(?:dollars?|bucks?|usd)\b/.test(after);
    const suffix = after.replace(/^(?:k\b|\s*(?:dollars?\b|bucks?\b|usd\b|cents?\b|¢))/, "");
    // Reject conflicting units even if the model selected the right digits.
    if (role && role !== "month" && /^\s*(?:\/|per |an? |each )\s*(?:shift|day|week|month|year)\b/i.test(suffix)) continue;
    if (role === "month" && /^\s*(?:\/|per |an? |each )\s*(?:day|week|year|shift|item|unit|piece|hr)\b/i.test(suffix)) continue;
    if (role === "hour" && /^\s*(?:\/|per |an? |each )\s*(?:item|unit|piece)\b/.test(suffix)) continue;
    if (role && role !== "hour" && /^\s*(?:\/|per |an? |each )\s*(?:robot )?(?:h|hr|hour)\b/.test(suffix)) continue;
    if (role ? !currency && !/^\s*(?:\/|per |an? )\s*(?:h|hr|hour|item|unit)\b/.test(suffix) : currency) continue;
    const normalized = thousands ? value * 1000 : cents ? value / 100 : value;
    if (normalized <= 1_000_000) return normalized;
  }
}

// Interpret a quoted set of workdays as a calendar, including ranges
// that cross the end of the week. Do not fill gaps in a variable schedule.
export function calendarDays(task: string, excerpt: string | null) {
  const line = excerpt?.trim().toLowerCase();
  if (!line || !task.includes(line)) return;
  if (/^(?:every |each )?weekday(s)?$/.test(line)) return 5;
  if (/^(?:every day|every day of the week|seven days a week|7 days a week)$/.test(line)) return 7;
  const days = ["sun","mon","tue","wed","thu","fri","sat"];
  const parts = line.replace(/\b(?:every|each)\s+/g, "").replace(/\b(sun(?:day)?|mon(?:day)?|tue(?:sday|s)?|wed(?:nesday)?|thu(?:rsday|r|rs)?|fri(?:day)?|sat(?:urday)?)s?\b\.?/g,
    day => String(days.indexOf(day.slice(0, 3))))
    .replace(/\b(?:to|through|thru)\b|[–—]/g, "-").replace(/\s*-\s*/g, "-")
    .split(/(?:\s+|,|&|\band\b)+/).filter(Boolean);
  if (!parts.length || /\d/.test(line)) return;
  const found = new Set<number>();
  for (const part of parts) {
    if (!/^[0-6](-[0-6])?$/.test(part)) return;
    const [start, end = start] = part.split("-").map(Number);
    for (let i = 0; i <= (end - start + 7) % 7; i++) found.add((i + start) % 7);
  }
  return found.size;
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
  const duration = (quote: string | null | undefined, most = 24) => {
    const value = amount(text, quote ?? null);
    if (!value || !quote) return;
    const hours = /\b(?:min(?:ute)?s?)\b/i.test(quote) ? value / 60 : value;
    return hours <= most ? hours : undefined;
  };
  const daily = duration(b.dailyHours);
  const days = amount(text, b.daysPerWeek ?? null) ?? calendarDays(text, b.daysPerWeek ?? null);
  const shiftHours = duration(b.shiftHours);
  const shifts = amount(text, b.shiftsPerWeek) ?? calendarDays(text, b.shiftsPerWeek);
  // Time on the job may occupy only part of a paid shift. A count of
  // shifts cannot supply the number of days that a daily workload repeats.
  const schedule = b.dailyHours
    ? daily && days && Number.isInteger(days) && days <= 7 ? daily * days : undefined
    : shiftHours && shifts && Number.isInteger(shifts) ? shiftHours * shifts
    // With no count of shifts, a person works one ordinary shift on each day stated.
    : shiftHours && !b.shiftsPerWeek && days && Number.isInteger(days) && days <= 7 ? shiftHours * days : undefined;
  // No ceiling here: a week longer than there is still conflicts with the daily figures, and is dropped below.
  const explicit = duration(b.weeklyHours, Infinity);
  const weekHours = explicit && schedule && explicit !== schedule ? undefined : explicit ?? schedule;
  const wage = amount(text, b.hourlyWage, "hour");
  const hour = amount(text, b.hourlyLimit, "hour");
  const item = amount(text, b.itemLimit, "item");
  const limit = hour ?? item;
  const maximum = limit && limit >= 0.0001 && !(hour && item)
    ? { unit: hour ? "usd_robot_hour" as const : "usd_item" as const, value: limit } : undefined;
  const installation = amount(text, b.installationLimit, "setup");
  return { people: crew(b.crewNow), after: crew(b.crewAfter), shiftHours,
    dailyHours: daily,
    // Keep an independently grounded calendar even if the job omits hours per day.
    ...(days && Number.isInteger(days) && days <= 7 && !(explicit && schedule && explicit !== schedule)
      ? { daysPerWeek: days } : {}),
    weekHours: parseJobNumbers({ weekHours }).ok ? weekHours : undefined,
    pay: wage && wage <= 10_000 ? wage : undefined, maximum,
    setupMaximum: installation && installation >= 0.0001 ? installation : undefined,
    payroll: retained ? b.payroll : "unknown" };
}
