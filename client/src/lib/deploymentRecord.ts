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

/* --------------------------------------------------------------------------------------------- problems */

/**
 * A problem either side reports once terms are agreed (spec 2026-12-09, "Problems"), kept as `problems` on the introduction
 * and seen only by the two sides. The other side may press "We're on it" (`seenAtIso`, once); either side may mark it fixed
 * (`fixedAtIso`/`fixedBy`, once).
 */
export const PROBLEM_KINDS = [
  { code: "stopped", label: "The robot stopped" },
  { code: "not_meeting_rule", label: "It is not meeting the success rule" },
  { code: "damage", label: "It damaged something" },
  { code: "safety", label: "A safety concern" },
  { code: "site_conditions", label: "It is not getting what it needs here (space, power, network, access)" },
  { code: "other", label: "Something else" },
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number]["code"];
export const PROBLEM_NOTE_MAX = 300;
export const PROBLEMS_MAX = 30;
export interface Problem { id: string; by: "site" | "company"; kind: ProblemKind; note?: string; atIso: string;
  seenAtIso?: string; fixedAtIso?: string; fixedBy?: "site" | "company" }
/** Shown under the report form. */
export const PROBLEM_REPORT_NOTE = "This goes to the other side by email and stays on this page. If someone is hurt or in danger, call emergency services first.";

/** The codes alone, as a non-empty tuple (for a route's schema). */
export const PROBLEM_KIND_CODES = PROBLEM_KINDS.map(item => item.code) as [ProblemKind, ...ProblemKind[]];
export const isProblemKind = (value: unknown): value is ProblemKind => PROBLEM_KINDS.some(item => item.code === value);
export const problemKindLabel = (code: ProblemKind): string => PROBLEM_KINDS.find(item => item.code === code)!.label;

const isSide = (value: unknown): value is "site" | "company" => value === "site" || value === "company";
const instantOf = (value: unknown): string | null => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

/**
 * Well-formed problems only, oldest first; never throws. An entry with an unknown kind or side, no `id` or no `atIso` is
 * dropped; a note over `PROBLEM_NOTE_MAX` or a malformed optional field is dropped and the entry kept. Nothing is cut.
 */
export function sanitizeProblems(value: unknown): Problem[] {
  if (!Array.isArray(value)) return [];
  const out: Problem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const atIso = instantOf(raw.atIso);
    if (typeof raw.id !== "string" || !raw.id || !isSide(raw.by) || !isProblemKind(raw.kind) || !atIso) continue;
    const note = typeof raw.note === "string" && raw.note.trim() && raw.note.length <= PROBLEM_NOTE_MAX ? raw.note : null;
    const seenAtIso = instantOf(raw.seenAtIso), fixedAtIso = instantOf(raw.fixedAtIso);
    out.push({ id: raw.id, by: raw.by, kind: raw.kind, ...(note ? { note } : {}), atIso, ...(seenAtIso ? { seenAtIso } : {}),
      ...(fixedAtIso && isSide(raw.fixedBy) ? { fixedAtIso, fixedBy: raw.fixedBy } : {}) });
  }
  return out.sort((a, b) => Date.parse(a.atIso) - Date.parse(b.atIso));
}
