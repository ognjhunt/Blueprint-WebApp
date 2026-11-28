/**
 * The public company list's one-minute read cache (`companyProfiles.ts`), kept apart so the offer's save can empty it
 * without importing the list (and without an import cycle). A company that pauses its offer, or saves it under another
 * statement, leaves the cached list at once; one whose approval or Terms lapse leaves it within a minute.
 */
export const PUBLIC_COMPANIES_FRESH_MS = 60_000;

let cached: { atMs: number; value: unknown } | null = null;

/** The cached value while it is under a minute old, else a fresh read (kept for the next minute). */
export async function cachedPublicCompanies<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  if (cached && nowMs - cached.atMs <= PUBLIC_COMPANIES_FRESH_MS) return cached.value as T;
  const value = await load();
  cached = { atMs: nowMs, value };
  return value;
}

export function resetPublicCompaniesCache() {
  cached = null;
}

/** Who the company is on its approved record, for the screening of its own words (`profileTextProblem`). */
export function companyIdentityOf(company: Record<string, any> | undefined): { company: string | null; person: string | null; email: string | null } {
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  return { company: text(company?.company), person: text(company?.name), email: text(company?.email) };
}
