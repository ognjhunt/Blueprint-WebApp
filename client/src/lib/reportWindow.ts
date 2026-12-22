export const DAY = 86_400_000;
export type ReportZone = "UTC" | "America/Chicago";
export type WindowInput = { from: string; until: string; zone: ReportZone };
export type ReportWindow = WindowInput & { start: number; end: number };
const chicago = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function wallTime(at: number, zone: ReportZone) {
  return zone === "UTC" ? new Date(at).toISOString().slice(0, 16) : chicago.format(at).replace(" ", "T");
}

// Resolve wall-clock times by round trip. Reject nonexistent and ambiguous Central times.
function instant(value: string, zone: ReportZone) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return NaN;
  const base = Date.parse(value + ":00Z");
  if (!Number.isFinite(base)) return NaN;
  const matches = (zone === "UTC" ? [0] : [5, 6]).map(hours => base + hours * 3600000)
    .filter(at => wallTime(at, zone) === value);
  return matches.length === 1 ? matches[0] : NaN;
}

export function parseWindow({ from, until, zone }: WindowInput, now: number): ReportWindow | undefined {
  if (zone !== "America/Chicago" && zone !== "UTC") return;
  const start = instant(from, zone), end = instant(until, zone);
  if (start >= now - 30 * DAY && start < end && end <= now) return { from, until, zone, start, end };
}
