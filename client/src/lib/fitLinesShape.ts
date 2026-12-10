/**
 * The shape of stored fit lines and the check a page runs on them. Kept apart from `offerFitLines`, which writes them and
 * imports `pilotOffers`, so `pilotOffers` can read stored fit lines without importing it back.
 */

/** Sentences ready to show, built for one reader. */
export interface FitLines { why: string[]; checks: string[]; pastWork?: string }

const FIT_LINES_MAX = 8;
const FIT_LINE_MAX_CHARS = 400;
const isLine = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= FIT_LINE_MAX_CHARS;
const linesOf = (value: unknown): string[] => Array.isArray(value) ? value.filter(isLine).slice(0, FIT_LINES_MAX) : [];

/** What a page accepts from the server: arrays of strings (each at most 400 characters, at most 8), else undefined. */
export function sanitizeFitLines(raw: unknown): FitLines | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  const why = linesOf(value.why), checks = linesOf(value.checks);
  const pastWork = isLine(value.pastWork) ? value.pastWork : undefined;
  if (!why.length && !checks.length && !pastWork) return undefined;
  return { why, checks, ...(pastWork ? { pastWork } : {}) };
}
