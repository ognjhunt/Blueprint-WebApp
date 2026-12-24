/**
 * The public company list's one-minute read cache (`companyProfiles.ts`), kept apart so the offer's save can empty it
 * without importing the list (and without an import cycle). A company that pauses its offer, or saves it under another
 * statement, leaves the cached list at once; one whose approval or Terms lapse leaves it within a minute.
 */
export const PUBLIC_COMPANIES_FRESH_MS = 60_000;

/** How many times the caches have been emptied: a read begun before the last time is returned, never kept. */
let resets = 0;

/** One answer kept `keptMs`, shared by everyone who asks while it is being read. A read that fails is not kept. */
function kept(keptMs: number) {
  let entry: { atMs: number; value: Promise<unknown> } | null = null;
  return {
    get<T>(load: () => Promise<T>, nowMs: number): Promise<T> {
      if (entry && nowMs - entry.atMs <= keptMs) return entry.value as Promise<T>;
      const begun = resets;
      const value = load();
      const made = { atMs: nowMs, value };
      if (begun === resets) entry = made;
      value.catch(() => { if (entry === made) entry = null; });
      return value;
    },
    forget() { entry = null; },
  };
}

const companies = kept(PUBLIC_COMPANIES_FRESH_MS);
/** The cached value while it is under a minute old, else a fresh read (kept for the next minute). */
export async function cachedPublicCompanies<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  return companies.get(load, nowMs);
}

/**
 * The listed companies' published offers for the job offers a described job sees (`publicJobOffers.ts`, owner,
 * 2026-12-16), kept the same minute and emptied by the same save as the list.
 */
const offers = kept(PUBLIC_COMPANIES_FRESH_MS);
export async function cachedPublicJobOffers<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  return offers.get(load, nowMs);
}

/**
 * A company's introduction counts as its card on the list shows them, kept ten minutes: counting reads its whole history
 * and the list is rebuilt every minute. Numbers only, never whether a company is listed. Emptied by the same save.
 */
export const COMPANY_COUNTS_FRESH_MS = 10 * 60_000;
const COUNTS_KEPT_MOST = 2000;
const counts = new Map<string, ReturnType<typeof kept>>();
export async function cachedCompanyCounts<T>(companyId: string, load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  let entry = counts.get(companyId);
  if (!entry) {
    if (counts.size >= COUNTS_KEPT_MOST) counts.delete(counts.keys().next().value!);
    counts.set(companyId, entry = kept(COMPANY_COUNTS_FRESH_MS));
  }
  return entry.get(load, nowMs);
}

export function resetPublicCompaniesCache() {
  resets += 1;
  companies.forget();
  offers.forget();
  counts.clear();
}

/** Who the company is on its approved record, for the screening of its own words (`profileTextProblem`). */
export function companyIdentityOf(company: Record<string, any> | undefined): { company: string | null; person: string | null; email: string | null } {
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  return { company: text(company?.company), person: text(company?.name), email: text(company?.email) };
}
