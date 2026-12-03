/**
 * The private research of a site's company (owner decision 2026-12-01, private use only). Blueprint knows little about
 * who a site is: its email, whose domain names its company when it is a work address, and the place it gave. When the
 * site's email is a work address, one automatic step reads that company's public home page and fills a private profile
 * (its name, industry, what it makes or does, rough size and the places the page names), used to check that the site is
 * a real operating business and to inform Blueprint's own work.
 *
 * Private: no deployment company sees any of it, on any page, card, email, digest, offer or match, and nothing of it
 * goes to the Pipeline. It is stored on the job record (`site_company_research`), its host and profile encrypted like
 * the site's other fields, and staff see the two flags on the admin job page (`jobConsoleData.ts`). The one way it
 * reaches anything a company reads is the other way round: the business name found is added to the site's identity that
 * is taken OUT of what companies read (`siteIdentity.ts`), never to the Pipeline's digest-bound task context.
 *
 * Mirrors the deployment company check (`companyCheck.ts`). Plain code decides: the job is a listed site job whose
 * poster is proven (`describedJob.posterProven`: a verified account, or the emailed link or code; owner, 2026-12-02: a job
 * is listed before its poster is proven, and an unproven address may not be the site's, so its domain is never read for
 * it), and whose poster's email is a work address (never a personal or throwaway provider, never an internal test job); the company's
 * website is `https://{email domain}` (then the `www.` host), fetched through the SSRF guard (`fetchPinnedPublicText`)
 * and still on that domain after redirects; nothing usable is recorded plainly, with no model call; a recent research of
 * the same domain (30 days) is reused instead of paying again; the job's one cap, a daily cap and a per-domain daily cap
 * are taken only when a call is about to reach the model (money is a hard stop), and over a cap the job waits for the
 * next day's sweep; each field the model returns is kept only when its quote is on the page word for word. The model
 * (`tasks/site-company-research.ts`) sees only the public page and its host.
 *
 * The two flags (`looks_operating`, `place_matches`) are notes for staff. They never hold or delay a job and never
 * change what is listed or shared: only privacy, rights and money stop work.
 *
 * The switch: `SITE_COMPANY_RESEARCH_ENABLED`, on unless set to "0", "false", "no" or "off". The owner, 2026-12-01,
 * having read that the Privacy Policy (2026-11-29.1) does not yet list reading a site's company website: "switch on by
 * default". Its OpenAI row names "reading a deployment company's website when it applies", not this.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { TEMPORARY_EMAIL_DOMAINS } from "../../client/src/lib/emailAddress";
import { US_STATE_NAMES, usStateCodeOf } from "../../client/src/lib/pilotOffers";
import type { EncryptedField } from "../types/field-encryption";
import { logger } from "../logger";
import { emailDomain, isPersonalEmailDomain, pageText, quoteOnPage } from "./companyCheck";
import { dailyCapSubjectKey } from "./durableDailyCaps";
import { decryptFieldValue, encryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { posterProven } from "./describedJob";
import { fetchPinnedPublicText } from "./publicFetchGuard";
import { SITE_COMPANY_RESEARCH_FIELD } from "./siteIdentity";
import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
import { backfillDuePage, dueDocs, recheckAfterMs, setNextDue, SITE_COMPANY_RESEARCH_DUE_FIELD, stampDueIfMissing } from "./dueSweep";

export { SITE_COMPANY_RESEARCH_FIELD };
export const SITE_COMPANY_RESEARCH_SCHEMA = "site_company_research.v1";
export const SITE_COMPANY_RESEARCH_FLAG = "SITE_COMPANY_RESEARCH_ENABLED";
const KIND = "site_company_research" as const;

/**
 * On unless `SITE_COMPANY_RESEARCH_ENABLED` is "0", "false", "no" or "off". The owner, 2026-12-01: "switch on by
 * default", having read that the current Privacy Policy does not yet list reading a site's company website.
 */
export function siteCompanyResearchEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !["0", "false", "no", "off"].includes(String(env[SITE_COMPANY_RESEARCH_FLAG] ?? "").trim().toLowerCase());
}

/** At most this many researches a day (UTC) across every site, counted only when a call is about to reach the model. */
export const SITE_COMPANY_RESEARCH_DAILY_CAP = 50;
/** At most this many a day for one email domain, counted with the day's, so one company cannot take the day's share. */
export const SITE_COMPANY_RESEARCH_DOMAIN_DAILY_CAP = 2;
/** A research of the same email domain this recent is reused for another job, at no cost. */
export const SITE_COMPANY_RESEARCH_REUSE_MS = 30 * 24 * 60 * 60 * 1000;
/** A research that could not finish for the moment (a cap, the website or the model) is tried again after a day. */
export const SITE_COMPANY_RESEARCH_RETRY_MS = 24 * 60 * 60 * 1000;
/** A website or a model that did not answer is tried this many times in all; then the job is left as it is. */
export const SITE_COMPANY_RESEARCH_MAX_ATTEMPTS = 3;
const MODEL_DEADLINE_MS = 45_000;
const MIN_PAGE_TEXT = 40;
const SWEEP_PER_PASS = 5;
/**
 * At most this many due jobs looked at a pass. Jobs not listed (held, withdrawn), and listed jobs whose poster is not proven
 * yet, are passed over without counting against the five researched, and their next look moves back, so old abandoned posts
 * cannot keep later listed jobs waiting (review of PR 1493).
 */
const SWEEP_EXAMINED_PER_PASS = 50;
const SWEEP_BACKFILL = "site_company_research_due_backfill";
const MAX_PLACES = 10;

export type SiteCompanyResearchOutcome =
  /** The model read the page; the profile holds what it found that the page says word for word. */
  | "researched"
  /** A research of the same email domain from another job, recent enough, was copied: no fetch, no model. */
  | "reused"
  /** The site's email is at a personal or throwaway provider (or there is none): its domain names no company. */
  | "not_a_work_email"
  | "redirected_off_domain"
  | "website_no_text"
  | "website_unreadable"
  | "no_model"
  | "model_unavailable"
  | "daily_cap"
  | "domain_daily_cap"
  | "job_cap"
  | "check_failed";

/** Outcomes that are the moment's, tried again a day later. */
const MOMENTARY: ReadonlySet<SiteCompanyResearchOutcome> = new Set(["website_unreadable", "no_model", "model_unavailable",
  "daily_cap", "domain_daily_cap", "job_cap", "check_failed"]);
/** Of those, the ones that count as a try (`SITE_COMPANY_RESEARCH_MAX_ATTEMPTS`): a cap or no model is no try. */
const COUNTED_TRIES: ReadonlySet<SiteCompanyResearchOutcome> = new Set(["website_unreadable", "model_unavailable", "check_failed"]);

export type PlaceMatch = "yes" | "no" | "unknown";
export type QuotedField = { value: string; quote: string };
export type CompanySize = "small" | "mid" | "large";

/** What the page says about the business, each field with its quote from the page; null where the page does not say. */
export interface SiteCompanyProfile {
  business_name: QuotedField | null;
  industry: QuotedField | null;
  what_it_does: QuotedField | null;
  size: { value: CompanySize; quote: string } | null;
  places: QuotedField[];
}

/** The one field on the job record. Its host and profile are encrypted; the flags are not, and name no one. */
export interface StoredSiteCompanyResearch {
  schema_version: typeof SITE_COMPANY_RESEARCH_SCHEMA;
  outcome: SiteCompanyResearchOutcome;
  checked_at_iso: string;
  /** Tries that counted (`COUNTED_TRIES`). */
  attempts: number;
  /** The email domain as a keyed hash (`dailyCapSubjectKey`), to find a research of the same domain; never the domain. */
  domain_key: string | null;
  /** The host the page was read on, encrypted. */
  source_host: EncryptedField | null;
  fetched_at_iso: string | null;
  model: string | null;
  /** sha256 of the page text the model read. */
  page_digest: string | null;
  /** `SiteCompanyProfile` as JSON, encrypted. */
  profile: EncryptedField | null;
  /** sha256 of that JSON. */
  profile_digest: string | null;
  /** The page was read on the domain and the model found a business name and what it does (plain code). */
  looks_operating: boolean | null;
  /** The job's own city or state is among the places the page names (plain code). */
  place_matches: PlaceMatch;
  /** The business name is used to take the name out of what companies read (`siteIdentity.ts`). */
  identity_name: boolean;
  /** Set when copied from another job's research of the same domain: when that research was made. */
  reused_from_checked_at_iso: string | null;
}

/* ------------------------------------------------------------------------------------------- plain code */

const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, "\"").replace(/[–—]/g, "-");
const words = (value: string) => ` ${fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** An email domain that names a company: not a personal provider, not a throwaway service, a dotted name. */
export function isWorkEmailDomain(domain: string): boolean {
  const value = domain.trim().toLowerCase();
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(value)
    && !isPersonalEmailDomain(value) && !TEMPORARY_EMAIL_DOMAINS.includes(value);
}

/** Still on the email's domain: the domain itself or a host under it (`www.`). Never a parent or another domain. */
export function onEmailDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.toLowerCase().replace(/\.$/, "") || null; } catch { return null; }
}

/** The email domain as a keyed hash: the same domain, the same key, under the server's own secret. */
export function siteCompanyDomainKey(domain: string): string {
  return `d1-${dailyCapSubjectKey("site_company_research_domain_key", domain.trim().toLowerCase())}`;
}

function quoted(raw: unknown, text: string, mustHoldValue: boolean): QuotedField | null {
  if (!raw || typeof raw !== "object") return null;
  const value = String((raw as Record<string, unknown>).value ?? "").trim().slice(0, 200);
  const quote = String((raw as Record<string, unknown>).quote ?? "").trim().slice(0, 300);
  if (!value || /^unknown\.?$/i.test(value) || !quoteOnPage(quote, text)) return null;
  if (mustHoldValue && !words(quote).includes(words(value))) return null;
  return { value, quote };
}

/**
 * What plain code keeps of the model's answer: each field whose quote is on the page word for word (`quoteOnPage`), the
 * name and each place only when its quote holds it, the size only as small, mid or large; anything else is unknown.
 */
export function checkedProfile(answer: unknown, text: string): SiteCompanyProfile {
  const raw = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>;
  const sizeField = quoted(raw.size, text, false);
  const size = sizeField && ["small", "mid", "large"].includes(sizeField.value.toLowerCase())
    ? { value: sizeField.value.toLowerCase() as CompanySize, quote: sizeField.quote } : null;
  const seen = new Set<string>();
  const places = (Array.isArray(raw.places) ? raw.places : []).slice(0, MAX_PLACES * 2)
    .map(place => quoted(place, text, true)).filter((place): place is QuotedField => {
      if (!place || seen.has(words(place.value))) return false;
      seen.add(words(place.value));
      return true;
    }).slice(0, MAX_PLACES);
  return { business_name: quoted(raw.business_name, text, true), industry: quoted(raw.industry, text, false),
    what_it_does: quoted(raw.what_it_does, text, false), size, places };
}

/** The page was read on the domain (the caller's part) and the model found a business name and what it does. */
export function looksOperating(profile: SiteCompanyProfile): boolean {
  return Boolean(profile.business_name && profile.what_it_does);
}

/**
 * Whether the job's own city or state (`jobCityState`: the structured fields the site gave) is among the places the page
 * names: "yes" when one is, "no" when the page names places and neither is among them, "unknown" when there is nothing
 * to compare (no place on the job, or none on the page). A state matches by its name or its two-letter code.
 */
export function placeMatches(places: QuotedField[], job: { city: string | null; state: string | null } | null): PlaceMatch {
  if (!job || (!job.city && !job.state) || !places.length) return "unknown";
  const code = usStateCodeOf(job.state);
  const names = [job.city, code ? US_STATE_NAMES[code] : job.state].filter((name): name is string => Boolean(name?.trim()))
    .map(name => words(name)).filter(name => name.trim());
  for (const place of places) {
    const said = words(place.value);
    if (names.some(name => said.includes(name))) return "yes";
    if (code && new RegExp(`(^|[^A-Za-z])${code}([^A-Za-z]|$)`).test(place.value)) return "yes";
  }
  return "no";
}

/**
 * Whether the business name fits the email's domain well enough to be taken out of what companies read: its letters run
 * together, one of its words of four or more letters, or its initials, are in the domain's name (every label but the
 * last). A name the page gives that has nothing to do with the domain (a slogan, a heading) is kept for staff only.
 */
export function nameFitsDomain(name: string, domain: string): boolean {
  const label = fold(domain).replace(/^www\./, "").split(".").slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  const parts = fold(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const compact = parts.join("");
  if (!label || compact.length < 3) return false;
  return label.includes(compact) || compact.includes(label) || parts.some(part => part.length >= 4 && label.includes(part))
    || (parts.length >= 2 && parts.map(part => part[0]).join("") === label);
}

const digestOf = (value: string) => `sha256:${createHash("sha256").update(value).digest("hex")}`;

/* ------------------------------------------------------------------------------------------- what it uses */

type ModelRun = { output: unknown; model: string | null; costUsd: number | null };

export interface SiteCompanyResearchDeps {
  now: () => Date;
  /** The home page as HTML, through the SSRF guard; the final URL after redirects. */
  fetchPage: (url: string) => Promise<{ status: number; finalUrl: string; html: string }>;
  /** Whether a model provider may be asked at all; asked before anything is fetched or counted. */
  modelReady: () => Promise<boolean>;
  /** The most one call over this prompt can cost (`laneRunMaximumUsd`), held against the job's one cap; null: no call. */
  maximumUsd: (promptBytes: number) => Promise<number | null>;
  /** The model's answer (unchecked) and what the run cost; `output` null when it did not answer in time. */
  askModel: (input: { websiteHost: string; pageText: string }) => Promise<ModelRun>;
  /** The job's structured city and state (`jobCityState`). */
  cityState: (record: Record<string, any>) => Promise<{ city: string | null; state: string | null } | null>;
}

const defaultDeps: SiteCompanyResearchDeps = {
  now: () => new Date(),
  async fetchPage(url) {
    const page = await fetchPinnedPublicText(url, { maxBytes: 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3,
      contentTypes: /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/ });
    return { status: page.status, finalUrl: page.finalUrl, html: page.text };
  },
  async modelReady() {
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    return getStructuredProviderOrder(KIND).length > 0;
  },
  async maximumUsd(promptBytes) {
    const { laneRunMaximumUsd } = await import("./jobLaneSpend");
    return laneRunMaximumUsd(KIND, promptBytes);
  },
  async askModel(input) {
    const [{ runAgentTask }, { runCostUsd }] = await Promise.all([import("../agents/runtime"), import("./jobLaneSpend")]);
    const run = runAgentTask<{ websiteHost: string; pageText: string }, unknown>({ kind: KIND, input }, { dispatchQueuedOnFinish: false })
      .catch(() => null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), MODEL_DEADLINE_MS); });
    const result = await Promise.race([run, deadline]).finally(() => clearTimeout(timer));
    // Past the deadline or thrown, its cost cannot be told: the job's hold stays whole.
    if (!result) return { output: null, model: null, costUsd: null };
    return { output: result.status === "completed" ? result.output ?? null : null, model: result.model ?? null,
      costUsd: runCostUsd(result as { artifacts?: Record<string, unknown> }) };
  },
  async cityState(record) {
    const { jobCityState } = await import("./companyJobPage");
    return jobCityState(record);
  },
};

/** The day's share and the domain's, together, all or nothing; counted only when a call is about to reach the model. */
async function takeDailyShares(domain: string, now: Date): Promise<"ok" | "daily_cap" | "domain_daily_cap" | "unavailable"> {
  const { consumeDailyCaps } = await import("./durableDailyCaps");
  const decision = await consumeDailyCaps({ scope: "site_company_research", failClosed: true, caps: [
    { name: "site_company_research", limit: SITE_COMPANY_RESEARCH_DAILY_CAP },
    { name: "site_company_research_domain", limit: SITE_COMPANY_RESEARCH_DOMAIN_DAILY_CAP, subject: domain },
  ] }, { now: () => now });
  if (decision.allowed) return "ok";
  if (decision.reason !== "limit_reached") return "unavailable";
  return decision.cap === "site_company_research_domain" ? "domain_daily_cap" : "daily_cap";
}

/* ------------------------------------------------------------------------------------------- one job */

/**
 * A site's job, not an internal test job, whose poster is proven: the only jobs researched. Listed is not enough (owner,
 * 2026-12-02): a job is listed before its poster is proven, and a typed address may not be the site's.
 */
export function researchableJob(record: Record<string, any> | null | undefined): boolean {
  return Boolean(record) && record!.request?.buyerType === "site_operator" && !isInternalTestJob(record!)
    && !record!.workspace_evaluation && posterProven(record);
}

/** A site's job that would be researched but for its poster's proof, which may still come (its emailed link or code). */
export function awaitingPosterProof(record: Record<string, any> | null | undefined): boolean {
  return Boolean(record) && record!.request?.buyerType === "site_operator" && !isInternalTestJob(record!)
    && !record!.workspace_evaluation && !posterProven(record);
}

/**
 * When the job is next due a research, by its stored research alone: now with none yet, a day after one that failed only
 * for the moment, within its tries; null when it is done.
 */
export function siteCompanyResearchDueAtMs(stored: unknown, nowMs: number): number | null {
  const prior = stored as Partial<StoredSiteCompanyResearch> | null | undefined;
  if (!prior || typeof prior !== "object" || prior.schema_version !== SITE_COMPANY_RESEARCH_SCHEMA) return nowMs;
  if (!prior.outcome || !MOMENTARY.has(prior.outcome)) return null;
  if (COUNTED_TRIES.has(prior.outcome) && Number(prior.attempts ?? 0) >= SITE_COMPANY_RESEARCH_MAX_ATTEMPTS) return null;
  const at = Date.parse(String(prior.checked_at_iso ?? ""));
  return Number.isFinite(at) ? at + SITE_COMPANY_RESEARCH_RETRY_MS : nowMs;
}

/** Whether the job is due a research: none yet, or one that failed only for the moment a day ago, within its tries. */
export function siteCompanyResearchDue(stored: unknown, nowMs: number): boolean {
  const at = siteCompanyResearchDueAtMs(stored, nowMs);
  return at !== null && at <= nowMs;
}

async function posterEmail(record: Record<string, any>): Promise<string | null> {
  const stored = record.contact?.email ?? record.contactEmail;
  if (stored === null || stored === undefined || stored === "") return null;
  return String(await decryptFieldValue(stored) ?? "").trim().toLowerCase() || null;
}

/** The home page at `https://{domain}/`, then `https://www.{domain}/`: the first read on the domain with a 2xx status. */
async function readHomePage(domain: string, deps: SiteCompanyResearchDeps):
  Promise<{ page: { finalUrl: string; html: string }; host: string } | { outcome: "website_unreadable" | "redirected_off_domain" }> {
  const bare = domain.replace(/^www\./, "");
  let offDomain = false;
  for (const url of [...new Set([`https://${domain}/`, `https://www.${bare}/`])]) {
    let page: Awaited<ReturnType<SiteCompanyResearchDeps["fetchPage"]>>;
    try { page = await deps.fetchPage(url); } catch { continue; }
    const host = hostOf(page.finalUrl);
    // The page must still be the company's own: a site that sends visitors to another domain is not evidence about it.
    if (!host || !onEmailDomain(host, bare)) { offDomain = true; continue; }
    if (page.status < 200 || page.status >= 300) continue;
    return { page, host };
  }
  return { outcome: offDomain ? "redirected_off_domain" : "website_unreadable" };
}

/** A copy of a recent research of the same domain from another job, or null. */
async function recentResearchOfDomain(domainKey: string, jobId: string, nowMs: number): Promise<StoredSiteCompanyResearch | null> {
  // Every job of the domain, not the first few: a recent reading may sit behind older failed ones (review of PR 1493). One
  // domain's jobs are few; the read is of the domain key only.
  const { docs } = await db!.collection("inboundRequests").where(`${SITE_COMPANY_RESEARCH_FIELD}.domain_key`, "==", domainKey).get();
  const found = docs.filter(doc => doc.id !== jobId).map(doc => doc.data()?.[SITE_COMPANY_RESEARCH_FIELD] as StoredSiteCompanyResearch)
    .filter(prior => prior?.schema_version === SITE_COMPANY_RESEARCH_SCHEMA && (prior.outcome === "researched" || prior.outcome === "reused")
      && prior.profile && nowMs - Date.parse(String(prior.fetched_at_iso ?? "")) < SITE_COMPANY_RESEARCH_REUSE_MS)
    .sort((a, b) => String(b.fetched_at_iso).localeCompare(String(a.fetched_at_iso)));
  return found[0] ?? null;
}

async function readProfile(field: EncryptedField): Promise<SiteCompanyProfile> {
  return JSON.parse(String(await decryptFieldValue(field))) as SiteCompanyProfile;
}

/** Written only while the job's research is still the one this run started from. */
async function storeResearch(jobId: string, prior: unknown, value: StoredSiteCompanyResearch): Promise<boolean> {
  const store = db!;
  const ref = store.collection("inboundRequests").doc(jobId);
  return store.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (!current) return false;
    const was = (current[SITE_COMPANY_RESEARCH_FIELD] ?? null) as { checked_at_iso?: string } | null;
    if ((was?.checked_at_iso ?? null) !== ((prior as { checked_at_iso?: string } | null)?.checked_at_iso ?? null)) return false;
    tx.set(ref, { [SITE_COMPANY_RESEARCH_FIELD]: value }, { merge: true });
    return true;
  });
}

/**
 * Research the company of one listed site job, once (or again after a momentary failure, `siteCompanyResearchDue`), and
 * store what was found on the job. Returns what was stored, or null when nothing was (switched off, not a listed site
 * job, not due, or the job's research changed meanwhile). Never changes anything a company sees.
 */
export async function researchSiteCompany(jobId: string, deps: SiteCompanyResearchDeps = defaultDeps):
  Promise<StoredSiteCompanyResearch | null> {
  if (!db || !siteCompanyResearchEnabled()) return null;
  const now = deps.now();
  const { loadCompanyJobAccess } = await import("./teamJobAccess");
  const { record, access } = await loadCompanyJobAccess(jobId);
  // Only once the job is listed and its poster proven (`researchableJob`): a junk post costs nothing.
  if (!record || !researchableJob(record) || !access.listed) return null;
  const prior = record[SITE_COMPANY_RESEARCH_FIELD] ?? null;
  if (!siteCompanyResearchDue(prior, now.getTime())) return null;
  const priorAttempts = prior?.schema_version === SITE_COMPANY_RESEARCH_SCHEMA ? Number(prior.attempts ?? 0) || 0 : 0;
  const base: StoredSiteCompanyResearch = { schema_version: SITE_COMPANY_RESEARCH_SCHEMA, outcome: "check_failed",
    checked_at_iso: now.toISOString(), attempts: priorAttempts, domain_key: null, source_host: null, fetched_at_iso: null,
    model: null, page_digest: null, profile: null, profile_digest: null, looks_operating: null, place_matches: "unknown",
    identity_name: false, reused_from_checked_at_iso: null };
  const save = async (value: StoredSiteCompanyResearch) => {
    const next = { ...value, attempts: value.attempts + (COUNTED_TRIES.has(value.outcome) ? 1 : 0) };
    return await storeResearch(jobId, prior, next) ? next : null;
  };

  let email: string | null;
  try { email = await posterEmail(record); } catch { return save(base); }
  const domain = email ? emailDomain(email) : "";
  if (!email || !isWorkEmailDomain(domain)) return save({ ...base, outcome: "not_a_work_email" });
  const domainKey = siteCompanyDomainKey(domain);
  const withDomain = { ...base, domain_key: domainKey };
  const cityState = await deps.cityState(record).catch(() => null);

  // One research per domain is enough: a recent one of another job is copied, with this job's own place compared.
  const recent = await recentResearchOfDomain(domainKey, jobId, now.getTime());
  // One that cannot be read is no research to copy: this job's own is made instead.
  const recentProfile = recent?.profile ? await readProfile(recent.profile).catch(() => null) : null;
  if (recent && recentProfile) {
    return save({ ...withDomain, outcome: "reused", source_host: recent.source_host, fetched_at_iso: recent.fetched_at_iso,
      model: recent.model, page_digest: recent.page_digest, profile: recent.profile, profile_digest: recent.profile_digest,
      looks_operating: recent.looks_operating, place_matches: placeMatches(recentProfile.places ?? [], cityState),
      identity_name: recent.identity_name, reused_from_checked_at_iso: recent.reused_from_checked_at_iso ?? recent.checked_at_iso });
  }

  // No model to ask: nothing is read or counted, and the next day's sweep tries again.
  if (!await deps.modelReady().catch(() => false)) return save({ ...withDomain, outcome: "no_model" });
  const read = await readHomePage(domain, deps);
  if ("outcome" in read) return save({ ...withDomain, outcome: read.outcome });
  const fetchedAtIso = deps.now().toISOString();
  const text = pageText(read.page.html);
  const host = read.host.replace(/^www\./, "");
  const fetched = { ...withDomain, source_host: await encryptFieldValue(read.host), fetched_at_iso: fetchedAtIso,
    page_digest: digestOf(text) };
  if (text.length < MIN_PAGE_TEXT) return save({ ...fetched, outcome: "website_no_text" });

  // Money, only now that the model is next: the job's one cap, then the day's share and the domain's.
  const input = { websiteHost: host, pageText: text };
  const { siteCompanyResearchTask } = await import("../agents/tasks/site-company-research");
  const maximumUsd = await deps.maximumUsd(Buffer.byteLength(siteCompanyResearchTask.build_prompt(input), "utf8")).catch(() => null);
  if (maximumUsd === null) return save({ ...fetched, outcome: "no_model" });
  const { holdJobLaneSpend, settleJobLaneSpend } = await import("./jobLaneSpend");
  const hold = await holdJobLaneSpend(jobId, KIND, maximumUsd).catch(() => ({ state: "unavailable" as const }));
  if (hold.state !== "held") return save({ ...fetched, outcome: hold.state === "cap" ? "job_cap" : "check_failed" });
  const shares = await takeDailyShares(domain, now).catch(() => "unavailable" as const);
  if (shares !== "ok") {
    await settleJobLaneSpend(jobId, hold.reservationId, 0, "no_provider_request").catch(() => undefined);
    return save({ ...fetched, outcome: shares === "unavailable" ? "check_failed" : shares });
  }
  let run: ModelRun;
  try { run = await deps.askModel(input); } catch { run = { output: null, model: null, costUsd: null }; }
  await settleJobLaneSpend(jobId, hold.reservationId, run.costUsd, run.costUsd === 0 ? "no_provider_request" : "reported_usage")
    .catch(error => logger.warn({ error, jobId }, "Could not settle the site company research's hold"));
  if (!run.output) return save({ ...fetched, outcome: "model_unavailable", model: run.model });

  const profile = checkedProfile(run.output, text);
  const json = JSON.stringify(profile);
  return save({ ...fetched, outcome: "researched", model: run.model, profile: await encryptFieldValue(json),
    profile_digest: digestOf(json), looks_operating: looksOperating(profile), place_matches: placeMatches(profile.places, cityState),
    identity_name: Boolean(profile.business_name && nameFitsDomain(profile.business_name.value, domain)) });
}

/**
 * The ops monitor's sweep (`betaOpsMonitor.ts`, step 16): listed site jobs not yet researched, or due again after a
 * momentary failure, at most five researched a pass. The caps still apply. Returns how many were stored.
 *
 * Only jobs owed a look are read (`SITE_COMPANY_RESEARCH_DUE_FIELD`): the listing record asks for one, and each look sets
 * the next, a day on after a momentary failure, none once the research is done. A job not listed yet (its poster not
 * proven, its words held) is passed over and looked at again as `unlistedJobRecheckAtMs` says; it never takes a listed
 * job's place.
 */
export async function sweepSiteCompanyResearch(deps: SiteCompanyResearchDeps = defaultDeps): Promise<number> {
  if (!db || !siteCompanyResearchEnabled()) return 0;
  const store = db;
  const nowMs = deps.now().getTime();
  // Jobs listed before the due time existed: each one researchable and due is given its time.
  await backfillDuePage({ name: SWEEP_BACKFILL, field: SITE_COMPANY_RESEARCH_DUE_FIELD, pageSize: 100, nowMs,
    query: store.collection("inboundRequests").where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION),
    visit: async doc => {
      // A job waiting only for its poster's proof is given its time too: the pass looks at it again until the proof comes.
      const due = researchableJob(doc.data()) ? siteCompanyResearchDueAtMs(doc.data()?.[SITE_COMPANY_RESEARCH_FIELD], nowMs)
        : awaitingPosterProof(doc.data()) ? nowMs : null;
      if (due !== null) await stampDueIfMissing(doc.ref, SITE_COMPANY_RESEARCH_DUE_FIELD, due);
    } });
  const { loadCompanyJobAccess, unlistedJobRecheckAtMs } = await import("./teamJobAccess");
  let stored = 0;
  for (const doc of await dueDocs("inboundRequests", SITE_COMPANY_RESEARCH_DUE_FIELD, nowMs, SWEEP_EXAMINED_PER_PASS)) {
    if (stored >= SWEEP_PER_PASS) break;
    const record = doc.data() ?? {};
    // Listed before its poster is proven (owner, 2026-12-02: a job is listed as it is posted): looked at again later, so a
    // proof made since starts its research; never researched before it.
    const listed = record.public_task_listing?.consentVersion === JOB_SHARED_LISTING_VERSION;
    let next = listed && researchableJob(record) ? siteCompanyResearchDueAtMs(record[SITE_COMPANY_RESEARCH_FIELD], nowMs)
      : listed && awaitingPosterProof(record) ? nowMs : null;
    try {
      if (next !== null && next <= nowMs) {
        const { access } = await loadCompanyJobAccess(doc.id, record);
        // An older job listed as its card only (`olderJobCard.ts`) is never read about: nothing is spent on it but its name check.
        if ("card" in access && access.card === true) next = null;
        else if (!access.listed || awaitingPosterProof(record)) next = unlistedJobRecheckAtMs(record, nowMs);
        else {
          const result = await researchSiteCompany(doc.id, deps);
          if (result) stored += 1;
          // Nothing stored: the job's research changed meanwhile, and the next look reads what it is now.
          next = result ? siteCompanyResearchDueAtMs(result, nowMs) : nowMs + recheckAfterMs(0);
        }
      }
    } catch (error) {
      next = nowMs + recheckAfterMs(0);
      logger.warn({ error, jobId: doc.id }, "Could not research the site's company");
    }
    await setNextDue(doc.ref, SITE_COMPANY_RESEARCH_DUE_FIELD, record[SITE_COMPANY_RESEARCH_DUE_FIELD], () => next)
      .catch(error => logger.warn({ error, jobId: doc.id }, "Could not set when the site's company research is next due"));
  }
  return stored;
}

/* ------------------------------------------------------------------------------------------- staff */

const PLACE_WORDS: Readonly<Record<PlaceMatch, string>> = {
  yes: "the places it names include the job's city or state",
  no: "the places it names do not include the job's city or state",
  unknown: "no place to compare with the job's",
};
const NOT_READ_WORDS: Readonly<Partial<Record<SiteCompanyResearchOutcome, string>>> = {
  not_a_work_email: "Its company was not looked up: the site's email is at a personal email provider.",
  redirected_off_domain: "Its company's website sends visitors to another domain, so it was not read.",
  website_no_text: "Its company's website has no text to read.",
  website_unreadable: "Its company's website could not be read",
  model_unavailable: "Its company's website was read, but the model did not answer",
  check_failed: "Its company could not be looked up",
};

/** The two flags, and one line for staff, from the stored research; null when the job has none. Never for a company. */
export async function siteCompanyResearchForStaff(record: Record<string, any>): Promise<{ looksOperating: boolean | null;
  placeMatches: PlaceMatch; line: string; atIso: string } | null> {
  const stored = record?.[SITE_COMPANY_RESEARCH_FIELD] as StoredSiteCompanyResearch | undefined;
  if (!stored || stored.schema_version !== SITE_COMPANY_RESEARCH_SCHEMA) return null;
  const flags = { looksOperating: stored.looks_operating ?? null, placeMatches: stored.place_matches ?? "unknown", atIso: stored.checked_at_iso };
  if (stored.outcome === "researched" || stored.outcome === "reused") {
    const host = stored.source_host ? await decryptFieldValue(stored.source_host).catch(() => null) : null;
    return { ...flags, line: `Its company's website${host ? ` (${host})` : ""}: ${stored.looks_operating
      ? "looks like an operating business" : "does not show an operating business"}; ${PLACE_WORDS[flags.placeMatches]}.` };
  }
  const tried = SITE_COMPANY_RESEARCH_MAX_ATTEMPTS <= Number(stored.attempts ?? 0);
  const words = NOT_READ_WORDS[stored.outcome];
  if (words && !MOMENTARY.has(stored.outcome)) return { ...flags, line: words };
  return { ...flags, line: `${words ?? "Its company is not looked up yet"}${tried ? "; it is not tried again." : "; it is tried again later."}` };
}
