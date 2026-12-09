/**
 * How a stopped deployment ended (spec 2026-12-09, "Marks"), read by the client and the server.
 *
 * Where both sides agreed the final terms under the `.2` statements (`finalTermsShowsEnding`), a "Stopped" mark carries
 * how it ended (`STOPPED_ENDINGS`) and, after "It stopped early", one reason from a list shared by both sides
 * (`STOPPED_EARLY_REASONS`); "Rather not say" records no reason (`RATHER_NOT_SAY_LABEL`). Each side's latest stopped
 * mark is read together (`stoppedReading`), and what a side recorded is a line under the deployment (`recordedLine`).
 */
export const STOPPED_ENDINGS = [
  { code: "agreed_length", label: "It ran its agreed length" },
  { code: "early", label: "It stopped early" },
] as const;
export type StoppedEnding = (typeof STOPPED_ENDINGS)[number]["code"];

export const STOPPED_EARLY_REASONS = [
  { code: "not_good_enough", label: "The robot could not do the job well enough" },
  { code: "broke_down", label: "It broke down too often" },
  { code: "site_conditions", label: "The site could not give the robot what it needed" },
  { code: "needs_changed", label: "The job or the site's needs changed" },
  { code: "cost", label: "Cost" },
  { code: "safety", label: "A safety concern" },
  { code: "other", label: "Something else" },
] as const;
export type StoppedEarlyReason = (typeof STOPPED_EARLY_REASONS)[number]["code"];

/** "How did it end?", asked when "Stopped" is pressed under `.2` terms. */
export const STOPPED_ENDING_QUESTION = "How did it end?";
/** Asked after "It stopped early". */
export const STOPPED_EARLY_QUESTION = "Why? Press one.";

/** The codes alone, as a non-empty tuple (for a route's schema). */
export const STOPPED_ENDING_CODES = STOPPED_ENDINGS.map(item => item.code) as [StoppedEnding, ...StoppedEnding[]];
export const STOPPED_EARLY_REASON_CODES = STOPPED_EARLY_REASONS.map(item => item.code) as [StoppedEarlyReason, ...StoppedEarlyReason[]];

export const isStoppedEnding = (value: unknown): value is StoppedEnding => STOPPED_ENDINGS.some(item => item.code === value);
export const isStoppedEarlyReason = (value: unknown): value is StoppedEarlyReason => STOPPED_EARLY_REASONS.some(item => item.code === value);

const endingLabel = (code: StoppedEnding) => STOPPED_ENDINGS.find(item => item.code === code)!.label;
const reasonLabel = (code: StoppedEarlyReason) => STOPPED_EARLY_REASONS.find(item => item.code === code)!.label;

export interface StoppedRecord { ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }
export type StoppedReading = "finished_as_agreed" | "stopped_early" | "stopped";

/** From each side's latest stopped mark (null: that side has none). */
export function stoppedReading(site: StoppedRecord | null, company: StoppedRecord | null): StoppedReading {
  const endings = [site, company].flatMap(record => record?.ending ? [record.ending] : []);
  if (!endings.length) return "stopped";
  if (endings.every(ending => ending === "agreed_length")) return "finished_as_agreed";
  if (endings.every(ending => ending === "early")) return "stopped_early";
  return "stopped";
}

/** What one side recorded, as a line under a stopped deployment; null when there is nothing to say. */
export function recordedLine(side: "site" | "company", record: StoppedRecord | null, reading: StoppedReading): string | null {
  if (reading === "finished_as_agreed" || !record) return null;
  const who = side === "site" ? "The site" : "The company";
  const reason = record.stoppedReason ? `${reasonLabel(record.stoppedReason)}.` : null;
  if (reading === "stopped_early") return reason ? `${who} recorded: ${reason}` : null;
  if (!record.ending) return null;
  return `${who} recorded: ${endingLabel(record.ending)}.${reason ? ` ${reason}` : ""}`;
}
