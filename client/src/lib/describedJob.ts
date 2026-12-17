/**
 * What this browser remembers about the job being described, so the post page and the company list read the same one
 * (owner, 2026-12-16): its kind, the numbers typed for the estimate, which of them the person changed from the example,
 * and the company the person picked to ask to meet.
 *
 * Pay an hour lives only here, in the browser (owner, 2026-12-16): it is never sent to the server, never stored on a job
 * and never shown to a company. Numbers the person never touched are the example's, not theirs; only touched numbers,
 * and never the pay, go with a job when it posts (`jobNumbers.ts`). Untouched numbers are read as the current example
 * for the job's kind (`numbersWithExample`, `jobEstimate.ts`).
 */
import { useEffect, useState } from "react";
import { parseJobNumbers, type JobNumbers } from "./jobNumbers";
import { COMPANY_SLUG } from "./companySlug";
import { numbersWithExample, type EstimateNumbers } from "./jobEstimate";
import { PILOT_OFFER_JOB_TYPES, type OfferJobType } from "./pilotOffers";
import { isIntroductionStatementVersion } from "./siteIntroductions";

export const DESCRIBED_JOB_KEY = "fs-described-job:v1";
export const PICKED_COMPANY_KEY = "fs-picked-company:v1";
/** Dispatched on `window` by every write and clear here, so the same tab re-reads (the `storage` event reaches only others). */
export const DESCRIBED_JOB_EVENT = "fs-described-job-change";

const NUMBER_KEYS = ["people", "weekHours", "payAnHour", "perHour"] as const satisfies ReadonlyArray<keyof EstimateNumbers>;

export interface DescribedJob {
  kind: OfferJobType | null;
  numbers: EstimateNumbers;
  /** Last explicit non-pay figures in the description. An override persists until that figure changes. */
  fromText?: JobNumbers;
  // Both are browser-only. Never include the storage object in a request.
  draftId?: string;
  payFromText?: number;
  /** True once the person changed that box from the example number. */
  touched: Record<keyof EstimateNumbers, boolean>;
  atIso: string;
}

/**
 * The company the person picked to ask to meet: its public page's slug and its name, the request once one is made, and the
 * version of the sentence shown beside the button when it was picked (the job page asks for the site only under that same
 * version; a pick without one, from before it was kept, is never pressed for the site).
 */
export interface PickedCompany { slug: string; name: string; requestId?: string; statementVersion?: string }
export const PICKED_NAME_MAX = 120;
const REQUEST_ID_MAX = 200;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const hasOnly = (raw: Record<string, unknown>, keys: readonly string[]) => Object.keys(raw).every(key => keys.includes(key));

function storageOf(kind: "localStorage" | "sessionStorage"): Storage | null {
  try { return typeof window === "undefined" ? null : window[kind] ?? null; } catch { return null; }
}
function readJson(kind: "localStorage" | "sessionStorage", key: string): unknown {
  try {
    const text = storageOf(kind)?.getItem(key);
    return typeof text === "string" ? JSON.parse(text) : null;
  } catch { return null; }
}
function changed(): void {
  try { window.dispatchEvent(new Event(DESCRIBED_JOB_EVENT)); } catch { /* no window: nothing listens */ }
}

/** A stored job, every field checked; null for anything malformed. */
export function sanitizeDescribedJob(value: unknown): DescribedJob | null {
  if (!isPlainObject(value) || !hasOnly(value, ["kind", "numbers", "touched", "atIso", "fromText", "draftId", "payFromText"])) return null;
  const { kind, numbers, touched, atIso } = value;
  const reading = parseJobNumbers(value.fromText);
  if (value.draftId !== undefined && (typeof value.draftId !== "string" || value.draftId.length > 120)) return null;
  if (value.payFromText !== undefined && (typeof value.payFromText !== "number" || !Number.isFinite(value.payFromText))) return null;
  if (!reading.ok) return null;
  if (kind !== null && !(PILOT_OFFER_JOB_TYPES as readonly unknown[]).includes(kind)) return null;
  if (!isPlainObject(numbers) || !hasOnly(numbers, NUMBER_KEYS) || !isPlainObject(touched) || !hasOnly(touched, NUMBER_KEYS)) return null;
  if (NUMBER_KEYS.some(key => !(numbers[key] === null || (typeof numbers[key] === "number" && Number.isFinite(numbers[key]))))) return null;
  if (NUMBER_KEYS.some(key => typeof touched[key] !== "boolean")) return null;
  if (typeof atIso !== "string" || Number.isNaN(Date.parse(atIso))) return null;
  return {
    kind: kind as OfferJobType | null,
    ...(typeof value.draftId === "string" ? { draftId: value.draftId } : {}),
    ...(typeof value.payFromText === "number" ? { payFromText: value.payFromText } : {}),
    ...(value.fromText ? { fromText: reading.numbers } : {}),
    numbers: Object.fromEntries(NUMBER_KEYS.map(key => [key, numbers[key]])) as unknown as EstimateNumbers,
    touched: Object.fromEntries(NUMBER_KEYS.map(key => [key, touched[key]])) as Record<keyof EstimateNumbers, boolean>,
    atIso,
  };
}

/**
 * The stored job, its untouched numbers taken from the current example for its kind (owner, 2026-12-16: "BLS pay, empty
 * pace"): a job stored before then with the old example's untouched pay and pace reads with the kind's pay and no pace.
 * A number the person changed is kept as they left it.
 */
export function readDescribedJob(): DescribedJob | null {
  const job = sanitizeDescribedJob(readJson("localStorage", DESCRIBED_JOB_KEY));
  return job && { ...job, numbers: numbersWithExample(job.numbers, job.touched, job.kind) };
}
/** Stores a well-formed job (anything else is not stored); never throws. */
export function writeDescribedJob(job: DescribedJob): void {
  const clean = sanitizeDescribedJob(job);
  if (!clean) return;
  try { storageOf("localStorage")?.setItem(DESCRIBED_JOB_KEY, JSON.stringify(clean)); } catch { return; }
  changed();
}
// The previous assessment remains recoverable in this tab while a new link
// has its own draft. Never copy contact details or task text here.
const PREVIOUS = "fs-previous-estimate:v1";
export function rememberEstimate(draftId: string) {
  const job = readDescribedJob();
  if (job?.draftId !== draftId) return;
  try { storageOf("sessionStorage")?.setItem(PREVIOUS, JSON.stringify(job)); } catch { /* optional */ }
}
export function previousEstimate(draftId: string) {
  const job = sanitizeDescribedJob(readJson("sessionStorage", PREVIOUS));
  return job?.draftId === draftId ? job : null;
}
export function clearDescribedJob(): void {
  try { storageOf("localStorage")?.removeItem(DESCRIBED_JOB_KEY); } catch { /* unavailable: nothing to clear */ }
  changed();
}

/** The job as stored, read again whenever another tab or this one changes it. */
export function useDescribedJob(): DescribedJob | null {
  const [job, setJob] = useState<DescribedJob | null>(() => readDescribedJob());
  useEffect(() => {
    const reread = () => setJob(readDescribedJob());
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === DESCRIBED_JOB_KEY) reread(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener(DESCRIBED_JOB_EVENT, reread);
    reread();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(DESCRIBED_JOB_EVENT, reread);
    };
  }, []);
  return job;
}

/**
 * A picked company, checked: a public page slug, a name of 1 to 120 characters, a request id when there is one, and a
 * known statement version when there is one.
 */
export function sanitizePickedCompany(value: unknown): PickedCompany | null {
  if (!isPlainObject(value) || !hasOnly(value, ["slug", "name", "requestId", "statementVersion"])) return null;
  const { slug, name, requestId, statementVersion } = value;
  if (typeof slug !== "string" || !COMPANY_SLUG.test(slug)) return null;
  if (typeof name !== "string" || !name.trim() || name.length > PICKED_NAME_MAX) return null;
  if (requestId !== undefined && (typeof requestId !== "string" || !requestId || requestId.length > REQUEST_ID_MAX)) return null;
  if (statementVersion !== undefined && !isIntroductionStatementVersion(statementVersion)) return null;
  return { slug, name, ...(requestId !== undefined ? { requestId } : {}), ...(statementVersion !== undefined ? { statementVersion } : {}) };
}

export function readPickedCompany(): PickedCompany | null {
  return sanitizePickedCompany(readJson("sessionStorage", PICKED_COMPANY_KEY));
}
/** Stores a well-formed pick (anything else is not stored); never throws. */
export function writePickedCompany(pick: PickedCompany): void {
  const clean = sanitizePickedCompany(pick);
  if (!clean) return;
  try { storageOf("sessionStorage")?.setItem(PICKED_COMPANY_KEY, JSON.stringify(clean)); } catch { return; }
  changed();
}
export function clearPickedCompany(): void {
  try { storageOf("sessionStorage")?.removeItem(PICKED_COMPANY_KEY); } catch { /* unavailable: nothing to clear */ }
  changed();
}
