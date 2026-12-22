/**
 * The public company list's one-minute read cache (`companyProfiles.ts`), kept apart so the offer's save can empty it
 * without importing the list (and without an import cycle). A company that pauses its offer, or saves it under another
 * statement, leaves the cached list at once; one whose approval or Terms lapse leaves it within a minute.
 */
export const PUBLIC_COMPANIES_FRESH_MS = 60_000;

let cached: { atMs: number; value: unknown } | null = null;
/** How many times the cache has been emptied: a read begun before the last time is returned, never kept. */
let resets = 0;

/** The cached value while it is under a minute old, else a fresh read (kept for the next minute). */
export async function cachedPublicCompanies<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  if (cached && nowMs - cached.atMs <= PUBLIC_COMPANIES_FRESH_MS) return cached.value as T;
  const begun = resets;
  const value = await load();
  if (begun === resets) cached = { atMs: nowMs, value };
  return value;
}

/**
 * The listed companies' published offers for the job offers a described job sees (`publicJobOffers.ts`, owner,
 * 2026-12-16), kept the same minute and emptied by the same save as the list.
 */
let cachedOffers: { atMs: number; value: unknown } | null = null;
export async function cachedPublicJobOffers<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  if (cachedOffers && nowMs - cachedOffers.atMs <= PUBLIC_COMPANIES_FRESH_MS) return cachedOffers.value as T;
  const begun = resets;
  const value = await load();
  if (begun === resets) cachedOffers = { atMs: nowMs, value };
  return value;
}

export function resetPublicCompaniesCache() {
  resets += 1;
  cached = null;
  cachedOffers = null;
}

/** Who the company is on its approved record, for the screening of its own words (`profileTextProblem`). */
export function companyIdentityOf(company: Record<string, any> | undefined): { company: string | null; person: string | null; email: string | null } {
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  return { company: text(company?.company), person: text(company?.name), email: text(company?.email) };
}
