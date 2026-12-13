/**
 * Firestore says a query's index is not built with code 9 (failed-precondition) and a message that names the index.
 * Indexes are deployed by hand, so a query that needs a new one reads this and falls back to the older read.
 */
export function isMissingIndexError(error: unknown): boolean {
  const value = error as { code?: unknown; message?: unknown; details?: unknown } | null | undefined;
  const code = String(value?.code ?? "").toLowerCase().replace(/_/g, "-");
  return ["9", "failed-precondition"].includes(code) && /index/i.test(`${value?.message ?? ""} ${value?.details ?? ""}`);
}
