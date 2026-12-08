/**
 * The automatic check on a new deployment company application (owner direction 2026-11-23: approval in minutes, not
 * days). The published rule: a company is approved at once when its work email is tied to its website and that website
 * shows it deploys robots. The application form no longer prints it (owner, 2026-12-01: "basically internal/TMI").
 * Everything the rule does not settle goes to the owner, with the reasons, and is decided with one press: on the
 * approvals page, or from the owner's email (`companyApplicationLinks.ts`).
 *
 * Plain code decides: the tie between the email's domain and the website (below; a personal email provider never
 * ties), the page fetched through the SSRF guard (`fetchPinnedPublicText`) and still the company's own after
 * redirects, the daily caps on automatic checks (money is a hard stop), and that the model's quote is on the page word
 * for word. The model (`tasks/company-website-check.ts`) decides only whether the page shows a company that deploys
 * robots, and sees only the public page and its host. An approval goes through `decideAccessApplication`, so it queues
 * the same approval email in the same transaction as a person's, and only while the application is still the one that
 * was checked.
 *
 * The tie (owner, 2026-12-02: faster, not looser), only on evidence the website's owner controls:
 * - "same": the email and the website share a registrable domain (`registrableDomain`: "sales.acme.com" and
 *   "robots.acme.com" do; "acme.github.io" and "other.github.io" do not);
 * - otherwise the website's home page (never a deeper page the applicant chose) is read, and it ties when it names the
 *   email's domain ("website_names_email_domain": a link to it or a subdomain, or an address at it in a mailto link or
 *   the text), or when the website sends visitors to the email's domain ("website_redirects_to_email_domain": a brand
 *   site whose home page goes to its parent's).
 * - The email's domain sending visitors to the website ("email_domain_redirects_to_website") is read too, counted
 *   against the domain's share, and shown to the owner, but never approves: a redirect, like a link, is set by the
 *   email domain's owner alone, so anyone could point a domain they own at a real company's website and apply as it.
 *
 * The reference list (owner, 2026-12-07: approve more on arrival): an application whose work email's registrable domain
 * and whose website's registrable domain are both the domain of a company in `docs/reference/ai-robot-deployment-companies.md`
 * (`server/data/aiRobotDeploymentDomains.json`) is approved at once with the tie "reference_list". That reads no page
 * and asks no model, so it takes no check from the day's caps. A personal email provider never reaches it.
 *
 * An approved company still signs in through a link sent to that email address, so an application made with someone
 * else's address approves nobody the inbox owner did not ask for.
 */
import { getDomain } from "tldts";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import {
  COMPANY_CHECK_DECIDED_BY, COMPANY_CHECK_SCHEMA, companyCheckDecisionNote,
  type CompanyCheck, type CompanyCheckReason, type DomainTie,
} from "../../client/src/lib/companyCheck";
import { logger } from "../logger";
import { fetchPinnedPublicText } from "./publicFetchGuard";
import { onReferenceList } from "./referenceCompanyDomains";
import {
  accessRecordId, decideAccessApplication, ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord,
} from "./robotTeamEarlyAccess";

/**
 * At most this many automatic checks a day (UTC), counted only when a check reaches the model (stress test round 2,
 * 2026-11-24: a hundred junk applications whose websites never answered used up the day's checks before the website was
 * even read). Over it, an application waits for the owner and is checked again the next day.
 */
export const COMPANY_CHECK_DAILY_CAP = 100;
/**
 * At most this many automatic checks a day for one email domain, counted before its website is read, so one domain's
 * applications cannot take the day's checks from every other company. Over it, the next day's sweep checks the rest.
 */
export const COMPANY_CHECK_DOMAIN_DAILY_CAP = 5;
export const COMPANY_CHECK_COUNTER_COLLECTION = "opsCompanyChecks";
const MODEL_DEADLINE_MS = 45_000;
const PAGE_TEXT_LIMIT = 20_000;
const MIN_PAGE_TEXT = 40;
const MIN_QUOTE = 12;

/**
 * Personal email providers: an address there is never a company's own domain. Since a website naming the email's
 * domain can tie the two (2026-12-02), a small company's own contact address at a provider's regional domain
 * ("acme@hotmail.co.uk" on its page) must not tie every other address there: the common regional and ISP mailboxes
 * are listed too.
 */
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com",
  "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me",
  "gmx.com", "gmx.net", "gmx.de", "mail.com", "yandex.com", "yandex.ru", "zoho.com", "zohomail.com", "qq.com",
  "163.com", "126.com", "hey.com", "fastmail.com", "tutanota.com", "web.de",
  "hotmail.co.uk", "hotmail.fr", "hotmail.de", "hotmail.it", "hotmail.es", "live.co.uk", "live.fr", "live.de", "outlook.de",
  "outlook.fr", "yahoo.co.uk", "yahoo.fr", "yahoo.de", "yahoo.ca", "yahoo.co.jp", "yahoo.com.au", "rocketmail.com",
  "gmx.us", "gmx.at", "gmx.ch", "mail.ru", "inbox.ru", "bk.ru", "list.ru", "rambler.ru", "ya.ru", "naver.com", "daum.net",
  "hanmail.net", "sina.com", "yeah.net", "foxmail.com", "rediffmail.com", "mailbox.org", "posteo.de", "tuta.io", "duck.com",
  "laposte.net", "orange.fr", "free.fr", "t-online.de", "libero.it", "btinternet.com", "comcast.net", "verizon.net", "att.net",
  "sbcglobal.net", "bigpond.com", "seznam.cz", "wp.pl", "o2.pl", "uol.com.br", "bol.com.br",
]);

/** A personal email provider's domain: an address there never names a company (also read by `siteCompanyResearch.ts`). */
export function isPersonalEmailDomain(domain: string): boolean {
  return FREE_MAIL.has(domain.trim().toLowerCase());
}

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split("@").pop() || "";
}

export function websiteHost(website: string | null | undefined): string | null {
  if (!website) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * The registrable domain of a host, the part one organization registers ("acme.com", "acme.co.uk"), from the Public
 * Suffix List with shared-hosting suffixes counted as public ("acme.github.io" is its own); null for an IP address, a
 * single label or a bare suffix.
 */
export function registrableDomain(host: string | null | undefined): string | null {
  const value = String(host ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!value) return null;
  return getDomain(value, { allowPrivateDomains: true }) || null;
}

/**
 * The "same organization" rule: the same registrable domain, with subdomains on either side ("sales.acme.com" and
 * "robots.acme.com" match; "acme.co.uk" and "other.co.uk", or "acme.github.io" and "other.github.io", do not).
 */
export function sameOrganization(host: string, domain: string): boolean {
  const own = registrableDomain(host);
  return own !== null && own === registrableDomain(domain);
}

/** Whether the email is at the website's own domain, and why not. */
export function domainMatch(email: string, website: string | null | undefined):
  { matches: true } | { matches: false; reason: Extract<CompanyCheckReason, "webmail" | "domain_mismatch" | "website_invalid"> } {
  const domain = emailDomain(email);
  if (!domain || FREE_MAIL.has(domain)) return { matches: false, reason: "webmail" };
  const host = websiteHost(website);
  if (!host) return { matches: false, reason: "website_invalid" };
  return sameOrganization(host, domain) ? { matches: true } : { matches: false, reason: "domain_mismatch" };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };

/** The visible text of an HTML page: no scripts, styles or tags, whitespace collapsed, at most 20,000 characters. */
export function pageText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name.toLowerCase()]
      ?? (/^#\d+$/.test(name) ? String.fromCodePoint(Number(name.slice(1))) : match))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PAGE_TEXT_LIMIT);
}

const normalized = (value: string) => value.toLowerCase()
  .replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, "\"").replace(/[–—]/g, "-")
  .replace(/\s+/g, " ").trim();

/** The model's quote, found word for word on the page (case, spacing and typographic quotes aside). */
export function quoteOnPage(quote: string, text: string): boolean {
  const needle = normalized(quote).replace(/^["'.\s]+|["'.\s]+$/g, "");
  return needle.length >= MIN_QUOTE && normalized(text).includes(needle);
}

const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/gi;
const ADDRESS = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
const decodeEntities = (value: string) => value.replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name.toLowerCase()]
  ?? (/^#\d+$/.test(name) ? String.fromCodePoint(Number(name.slice(1))) : match));
const decodedUri = (value: string) => { try { return decodeURIComponent(value); } catch { return value; } };

/**
 * Whether a page names a registrable domain: a link to it or one of its subdomains (an `href`, resolved against the
 * page), or an address at it, in a mailto link or in the page's visible text. Comments, scripts and styles do not count.
 */
export function pageNamesDomain(html: string, pageUrl: string, organization: string): boolean {
  const at = (host: string) => registrableDomain(host) === organization;
  const markup = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  for (const match of markup.matchAll(HREF)) {
    const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (/^mailto:/i.test(href)) {
      const addresses = decodedUri(href.slice("mailto:".length)).split("?")[0].split(/[,;]/);
      if (addresses.some(address => address.includes("@") && at(address.trim().split("@").pop()!))) return true;
      continue;
    }
    try {
      const url = new URL(href, pageUrl);
      if ((url.protocol === "https:" || url.protocol === "http:") && at(url.hostname)) return true;
    } catch { /* not a link */ }
  }
  for (const match of pageText(html).matchAll(ADDRESS)) if (at(match[1])) return true;
  return false;
}

type ModelAnswer = { deploys_robots: "yes" | "no" | "unclear"; evidence_quote: string; reason: string };

export interface CompanyCheckDeps {
  now: () => Date;
  /** The website's home page as HTML, through the SSRF guard; the final URL after redirects. */
  fetchPage: (url: string) => Promise<{ status: number; finalUrl: string; html: string }>;
  /** The model's answer, or null when no provider is set up ("no_model") or it did not answer ("model_unavailable"). */
  askModel: (input: { websiteHost: string; pageText: string }) => Promise<ModelAnswer | "no_model" | "model_unavailable">;
  /** Whether a model provider is set up at all; asked before the day's check is counted. Absent: assumed set up. */
  modelConfigured?: () => Promise<boolean>;
}

const defaultDeps: CompanyCheckDeps = {
  now: () => new Date(),
  async fetchPage(url) {
    const page = await fetchPinnedPublicText(url, { maxBytes: 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3,
      contentTypes: /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/ });
    return { status: page.status, finalUrl: page.finalUrl, html: page.text };
  },
  async modelConfigured() {
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    return getStructuredProviderOrder("company_website_check").length > 0;
  },
  async askModel(input) {
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    if (!getStructuredProviderOrder("company_website_check").length) return "no_model";
    const { runAgentTask } = await import("../agents/runtime");
    const run = runAgentTask<{ websiteHost: string; pageText: string }, ModelAnswer>({
      kind: "company_website_check", input }, { dispatchQueuedOnFinish: false });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), MODEL_DEADLINE_MS); });
    const result = await Promise.race([run, deadline]).finally(() => clearTimeout(timer));
    return result && result.status === "completed" && result.output ? result.output : "model_unavailable";
  },
};

/** Count one automatic check against today's cap; false when the cap is reached (nothing is counted then). */
export async function takeDailyCheck(now: Date): Promise<boolean> {
  if (!db) return false;
  const store = db;
  const ref = store.collection(COMPANY_CHECK_COUNTER_COLLECTION).doc(`day-${now.toISOString().slice(0, 10)}`);
  return store.runTransaction(async (tx) => {
    const count = Number((await tx.get(ref)).data()?.count ?? 0);
    if (count >= COMPANY_CHECK_DAILY_CAP) return false;
    tx.set(ref, { count: count + 1, updatedAtIso: now.toISOString() }, { merge: true });
    return true;
  });
}

/** Count one check for this email domain today; "cap" over `COMPANY_CHECK_DOMAIN_DAILY_CAP`, "unavailable" with no store. */
async function takeDomainCheck(domain: string, now: Date): Promise<"ok" | "cap" | "unavailable"> {
  const { consumeDailyCaps } = await import("./durableDailyCaps");
  const decision = await consumeDailyCaps({ scope: "company_check_domain", failClosed: true,
    caps: [{ name: "company_check_domain", limit: COMPANY_CHECK_DOMAIN_DAILY_CAP, subject: domain }] }, { now: () => now });
  return decision.allowed ? "ok" : decision.reason === "limit_reached" ? "cap" : "unavailable";
}

/** The https form of the website the applicant gave. */
function httpsForm(website: string): string | null {
  try {
    const url = new URL(website);
    url.protocol = "https:";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** The website's home page, in https: the page a tie to another domain is read from. */
function homePageOf(website: string): string | null {
  try {
    return `https://${new URL(website).host}/`;
  } catch {
    return null;
  }
}

/** One step of the rule, for the owner's trial run (`tryCompanyRule`): what it found, and why it stopped there if it did. */
export type CompanyCheckStep = {
  step: "domain" | "domain_share" | "website" | "still_on_domain" | "tie" | "email_domain" | "page_text" | "day_share" | "model"
    | "quote";
  ok: boolean;
  detail: string;
};

/**
 * How a run of the rule counts against the day. An application's run takes its domain's share and the day's cap
 * (`takeDomainCheck`, `takeDailyCheck`); the owner's trial run takes neither and counts against its own small cap
 * instead (`takeOwnerTrial`), so it never uses a check an applicant would need.
 */
export type CompanyCheckCounting = { domainShare: (domain: string, now: Date) => Promise<"ok" | "cap" | "unavailable">;
  dayShare: (now: Date) => Promise<boolean> };
const APPLICANT_COUNTING: CompanyCheckCounting = { domainShare: takeDomainCheck, dayShare: takeDailyCheck };

/** What the rule finds for this application, without writing anything but the day's counters. */
export async function assessCompany(record: Pick<RobotTeamAccessRecord, "email" | "website">,
  deps: CompanyCheckDeps = defaultDeps, options: { counting?: CompanyCheckCounting; onStep?: (step: CompanyCheckStep) => void } = {},
): Promise<CompanyCheck> {
  const counting = options.counting ?? APPLICANT_COUNTING;
  const note = (step: CompanyCheckStep["step"], ok: boolean, detail: string) => options.onStep?.({ step, ok, detail });
  const now = deps.now();
  const base = { schemaVersion: COMPANY_CHECK_SCHEMA, checkedAtIso: now.toISOString(), emailDomain: emailDomain(record.email),
    website: record.website ?? null };
  const needsOwner = (reasons: CompanyCheckReason[], extra: Partial<CompanyCheck> = {}): CompanyCheck =>
    ({ ...base, outcome: "needs_owner", reasons, ...extra });
  const domain = emailDomain(record.email);
  if (!domain || FREE_MAIL.has(domain)) { note("domain", false, "webmail"); return needsOwner(["webmail"]); }
  const host = websiteHost(record.website);
  const siteOrg = registrableDomain(host);
  if (!siteOrg) { note("domain", false, "website_invalid"); return needsOwner(["website_invalid"]); }
  const emailOrg = registrableDomain(domain);
  if (!emailOrg) { note("domain", false, "domain_mismatch"); return needsOwner(["domain_mismatch"]); }
  const same = emailOrg === siteOrg;
  if (same && onReferenceList(emailOrg)) {
    note("domain", true, `${domain} and the website are at a reference-list company's domain`);
    return { ...base, outcome: "approved", reasons: [], domainTie: "reference_list" };
  }
  note("domain", same, same ? `${domain} is the website's domain`
    : `${domain} is not the website's domain: the website's home page is read for a tie to it`);
  // The same domain: the page the applicant gave, as before. Another domain: the website's home page only, never a deeper
  // page the applicant chose, where someone else could have posted a link.
  const url = same ? httpsForm(record.website!) : homePageOf(record.website!);
  if (!url) return needsOwner(["website_invalid"]);
  // One domain's share of the day first, then the website; the day's cap only once the model is next (money).
  const domainShare = await counting.domainShare(domain, now);
  note("domain_share", domainShare === "ok", domainShare);
  if (domainShare !== "ok") return needsOwner([domainShare === "cap" ? "domain_daily_check_cap" : "check_failed"]);
  let page: Awaited<ReturnType<CompanyCheckDeps["fetchPage"]>>;
  try { page = await deps.fetchPage(url); } catch (error) {
    note("website", false, `not read: ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    return needsOwner(["website_unreadable"]);
  }
  note("website", page.status >= 200 && page.status < 300, `HTTP ${page.status} at ${websiteHost(page.finalUrl) ?? "unknown host"}`);
  // The page must still be the company's own: the website's domain, or the email's (a brand site that sends visitors to
  // its parent's). Another domain is not evidence about it. Checked before the page's status, so a brand site sent to a
  // page that errors says so, not "unreadable".
  const finalOrg = registrableDomain(websiteHost(page.finalUrl));
  const onDomain = finalOrg !== null && (finalOrg === siteOrg || finalOrg === emailOrg);
  note("still_on_domain", onDomain, !onDomain ? "redirected_off_domain" : finalOrg === siteOrg ? "yes" : "sent to the work email's domain");
  if (!onDomain) return needsOwner(["redirected_off_domain"]);
  if (page.status < 200 || page.status >= 300) return needsOwner(["website_unreadable"]);
  const tie: DomainTie | null = same ? "same" : finalOrg === emailOrg ? "website_redirects_to_email_domain"
    : pageNamesDomain(page.html, page.finalUrl, emailOrg) ? "website_names_email_domain" : null;
  if (!tie) {
    // Shown to the owner, never approved on: the email domain's own redirect is its owner's word alone.
    const sends = await emailDomainSendsToWebsite(emailOrg, siteOrg, domain, deps, counting, now, note);
    note("tie", false, sends ? "email_domain_redirects_to_website (the rule does not approve on it alone)" : "none found");
    return sends ? needsOwner(["email_domain_tie_only"], { domainTie: "email_domain_redirects_to_website" }) : needsOwner(["domain_mismatch"]);
  }
  note("tie", true, tie);
  const tied = { domainTie: tie };
  const text = pageText(page.html);
  note("page_text", text.length >= MIN_PAGE_TEXT, `${text.length} characters of text`);
  if (text.length < MIN_PAGE_TEXT) return needsOwner(["website_no_text"], tied);
  // No model set up: nothing to count against the day (money is counted only when the model can be asked).
  if (deps.modelConfigured && !await deps.modelConfigured()) { note("model", false, "no_model"); return needsOwner(["no_model"], tied); }
  const dayShare = await counting.dayShare(now);
  note("day_share", dayShare, dayShare ? "ok" : "cap");
  if (!dayShare) return needsOwner(["daily_check_cap"], tied);
  let answer: Awaited<ReturnType<CompanyCheckDeps["askModel"]>>;
  try { answer = await deps.askModel({ websiteHost: websiteHost(page.finalUrl)!, pageText: text }); }
  catch { note("model", false, "model_unavailable"); return needsOwner(["model_unavailable"], tied); }
  if (answer === "no_model" || answer === "model_unavailable") { note("model", false, answer); return needsOwner([answer], tied); }
  const said = { ...tied, modelAnswer: answer.deploys_robots, modelReason: String(answer.reason ?? "").trim().slice(0, 300) || undefined };
  note("model", answer.deploys_robots === "yes", `${answer.deploys_robots}${said.modelReason ? `: ${said.modelReason}` : ""}`);
  if (answer.deploys_robots === "no") return needsOwner(["not_a_robot_company"], said);
  if (answer.deploys_robots !== "yes") return needsOwner(["unclear"], said);
  const quote = String(answer.evidence_quote ?? "").trim().slice(0, 300);
  const found = quoteOnPage(quote, text);
  note("quote", found, found ? `on the page: "${quote}"` : `not on the page: "${quote}"`);
  if (!found) return needsOwner(["quote_not_found"], said);
  return { ...base, outcome: "approved", reasons: [], ...said, evidenceQuote: quote };
}

/**
 * Whether the email domain's home page ends, after redirects, on the website's registrable domain. A second fetch for
 * one application, so it takes its own unit of the email domain's share of the day; refused, it is not read.
 */
async function emailDomainSendsToWebsite(emailOrg: string, siteOrg: string, domain: string, deps: CompanyCheckDeps,
  counting: CompanyCheckCounting, now: Date, note: (step: CompanyCheckStep["step"], ok: boolean, detail: string) => void): Promise<boolean> {
  const share = await counting.domainShare(domain, now);
  if (share !== "ok") { note("email_domain", false, `not read: ${share}`); return false; }
  try {
    const page = await deps.fetchPage(`https://${emailOrg}/`);
    const sends = registrableDomain(websiteHost(page.finalUrl)) === siteOrg;
    note("email_domain", sends, `HTTP ${page.status} at ${websiteHost(page.finalUrl) ?? "unknown host"}`);
    return sends;
  } catch (error) {
    note("email_domain", false, `not read: ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    return false;
  }
}

/** At most this many owner trial runs a day (UTC), apart from applicants' checks: each may make one model call (money). */
export const COMPANY_RULE_TRIAL_DAILY_CAP = 10;

async function takeOwnerTrial(now: Date): Promise<boolean> {
  const { consumeDailyCaps } = await import("./durableDailyCaps");
  const decision = await consumeDailyCaps({ scope: "company_rule_trial", failClosed: true,
    caps: [{ name: "company_rule_trial", limit: COMPANY_RULE_TRIAL_DAILY_CAP }] }, { now: () => now });
  return decision.allowed;
}

/**
 * The owner's trial run of the rule (outreach gap 1, 2026-11-27): the rule once, exactly as an application meets it, on
 * a work email domain and a website the owner types, before the first real applicant. It records no application, no
 * approval and no email. It takes neither the domain's share nor the applicants' day cap; it counts against its own cap
 * of ten a day instead, taken only once the model is next. Its model call is recorded in `agentRuns` like any check's.
 */
export async function tryCompanyRule(input: { emailDomain: string; website: string }, deps: CompanyCheckDeps = defaultDeps):
  Promise<{ check: CompanyCheck; steps: CompanyCheckStep[] }> {
  const steps: CompanyCheckStep[] = [];
  const domain = input.emailDomain.trim().toLowerCase().replace(/^.*@/, "");
  const typed = input.website.trim();
  const website = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  const check = await assessCompany({ email: `rule-trial@${domain}`, website }, deps, {
    counting: { domainShare: async () => "ok", dayShare: takeOwnerTrial }, onStep: (step) => { steps.push(step); } });
  return { check, steps: steps.filter((step) => step.step !== "domain_share") };
}

/** Same application as the one checked: still waiting, at the same email and website. */
function stillTheCheckedApplication(prior: RobotTeamAccessRecord, checked: Pick<RobotTeamAccessRecord, "email" | "website">) {
  return prior.status === "applied" && prior.email === checked.email && (prior.website ?? null) === (checked.website ?? null);
}

/**
 * A waiting application whose check failed only for the moment (a website or a model that did not answer) is tried again
 * an hour later (owner, 2026-12-02: it was a day). One held by a day's cap is tried once the UTC day has turned, when the
 * cap has room again; the caps themselves still bound every try.
 */
export const COMPANY_APPLICATION_RETRY_MS = 60 * 60 * 1000;
const DAY_CAP_REASONS: ReadonlySet<CompanyCheckReason> = new Set(["daily_check_cap", "domain_daily_check_cap"]);
const utcDayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Whether a waiting application is due a check: it has none, or its last one failed only for the moment (above). Such
 * a check is as if not made, so the sweep tries again (stress test round 2, 2026-11-24: a real company that met the cap
 * was never checked again).
 */
export function applicationCheckDue(check: CompanyCheck | null | undefined, nowMs: number): boolean {
  if (!check) return true;
  if (!momentary(check)) return false;
  const at = Date.parse(String(check.checkedAtIso ?? ""));
  if (!Number.isFinite(at)) return true;
  if (check.reasons.some(reason => DAY_CAP_REASONS.has(reason))) return utcDayOf(nowMs) > utcDayOf(at);
  return nowMs - at >= COMPANY_APPLICATION_RETRY_MS;
}

/**
 * Run the check once for a new application, or again for one whose last check failed only for the moment
 * (`applicationCheckDue`), and record it: an approval through the same decision as a person's (and its approval
 * email), anything else stored for the owner. A decision made meanwhile, or a changed application, is left as it is.
 * Returns what was recorded, or null when nothing was.
 */
export async function checkCompanyApplication(recordId: string, deps: CompanyCheckDeps = defaultDeps): Promise<CompanyCheck | null> {
  if (!db) return null;
  const store = db;
  const ref = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(recordId);
  const record = (await ref.get()).data() as RobotTeamAccessRecord | undefined;
  if (!record || record.status !== "applied" || record.partnerRole === "technology"
    || !applicationCheckDue(record.companyCheck, deps.now().getTime())) return null;
  if (accessRecordId(record.email) !== recordId) return null;
  const checked = { email: record.email, website: record.website ?? null };
  const check = await assessCompany(checked, deps);
  if (check.outcome === "approved") {
    const decided = await decideAccessApplication({ id: recordId, status: "approved", note: companyCheckDecisionNote(check.domainTie),
      decidedBy: COMPANY_CHECK_DECIDED_BY, guard: (prior) => stillTheCheckedApplication(prior, checked),
      extra: { companyCheck: check } });
    return decided ? check : null;
  }
  const stored = await store.runTransaction(async (tx) => {
    const prior = (await tx.get(ref)).data() as RobotTeamAccessRecord | undefined;
    if (!prior || !stillTheCheckedApplication(prior, checked)) return false;
    tx.set(ref, { companyCheck: check }, { merge: true });
    return true;
  });
  return stored ? check : null;
}

/**
 * After a new deployment company applies: run the check, then ring Slack with what it found ("approved automatically"
 * or "needs you", with the reasons). Never throws; a check that cannot run at all still rings as "needs you".
 */
export async function checkNewCompanyApplication(record: Pick<RobotTeamAccessRecord, "email"> & { companyCheck?: CompanyCheck | null },
  deps: CompanyCheckDeps = defaultDeps): Promise<void> {
  const { notifyOwnerOfApplication } = await import("./ownerApplicationNotice");
  // A check tried again after a momentary failure rings only when it settles something: once an hour per waiting company
  // would be noise, and the owner already has it with its reasons.
  const retry = Boolean(record.companyCheck);
  let check: CompanyCheck | null = null;
  let failed = false;
  try {
    check = await checkCompanyApplication(accessRecordId(record.email), deps);
  } catch (error) {
    failed = true;
    logger.warn({ error }, "The automatic company check could not run");
  }
  if (retry && (failed || !check || momentary(check))) return;
  // Nothing recorded and nothing failed: the application was decided or changed meanwhile; the plain bell.
  const rung = check ? { outcome: check.outcome, reasons: check.reasons as string[],
    ...(check.domainTie && check.domainTie !== "same" ? { domainTie: check.domainTie } : {}) }
    : failed ? { outcome: "needs_owner" as const, reasons: ["check_failed"] } : undefined;
  // The Slack bell and the owner's email, once per application (`ownerApplicationNotice.ts`), with the one-press links
  // while it waits.
  await notifyOwnerOfApplication({ email: record.email, autoApproved: rung?.outcome === "approved",
    ...(rung ? { check: rung } : {}) }).catch(() => undefined);
}

/** An application left unchecked this long (the server restarted mid-check, or it came before the rule) is swept. */
export const COMPANY_CHECK_SWEEP_AFTER_MS = 10 * 60 * 1000;
const SWEEP_PER_PASS = 5;
const SWEEP_PAGE_SIZE = 200;
const SWEEP_MAX_PAGES = 50;

/**
 * The ops monitor's catch-up (`betaOpsMonitor.ts`, step 8): a waiting deployment-company application with no check
 * after ten minutes is checked now and Slack rings with what was found, as at the moment it applied; one whose check
 * failed only for the moment is checked again an hour later, or the next day after a cap (`applicationCheckDue`). At most five a pass, unchecked ones
 * first, then oldest first; the daily caps still apply. Returns how many were checked.
 */
export async function sweepUncheckedCompanyApplications(nowMs = Date.now(), deps: CompanyCheckDeps = defaultDeps): Promise<number> {
  if (!db) return 0;
  // Every waiting application is read, a page at a time by document id: checked ones waiting for the owner never
  // hide an unchecked one behind them.
  const found: Array<{ id: string; record: RobotTeamAccessRecord }> = [];
  let after: string | null = null;
  for (let page = 0; page < SWEEP_MAX_PAGES; page += 1) {
    let query = db.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "applied").orderBy("__name__").limit(SWEEP_PAGE_SIZE);
    if (after) query = query.startAfter(after);
    const { docs } = await query.get();
    found.push(...docs.map(doc => ({ id: doc.id, record: doc.data() as RobotTeamAccessRecord })));
    if (docs.length < SWEEP_PAGE_SIZE) break;
    after = docs[docs.length - 1].id;
  }
  const due = found
    .filter(({ id, record }) => applicationCheckDue(record.companyCheck, nowMs) && record.partnerRole !== "technology"
      && typeof record.email === "string" && accessRecordId(record.email) === id
      && Date.parse(String(record.appliedAtIso ?? "")) <= nowMs - COMPANY_CHECK_SWEEP_AFTER_MS)
    .sort((a, b) => Number(Boolean(a.record.companyCheck)) - Number(Boolean(b.record.companyCheck))
      || String(a.record.appliedAtIso).localeCompare(String(b.record.appliedAtIso)))
    .slice(0, SWEEP_PER_PASS);
  for (const { record } of due) await checkNewCompanyApplication(record, deps);
  return due.length;
}

/* --------------------------------------------------------------- re-checking approved companies */

/**
 * The published rule is checked again for every company it approved (owner, 2026-11-23, after freight marketplaces:
 * a carrier's authority and insurance are watched for as long as it can book, not only at sign-up). Every 90 days a
 * company the rule approved is assessed again exactly as an application is (`assessCompany`). A company that still
 * passes is recorded so; one that no longer passes keeps its access (only privacy, rights and money stop anything) and
 * the owner is told once, on the change, with the reasons. A failure that may be the moment's (the website did not
 * answer, the model did not, today's cap) is tried again the next day and told only on the third in a row.
 */
export const COMPANY_RECHECK_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
export const COMPANY_RECHECK_RETRY_MS = 24 * 60 * 60 * 1000;
export const COMPANY_RECHECK_TELL_AFTER_PASSING_FAILURES = 3;
const RECHECK_PER_PASS = 3;
const MOMENTARY: ReadonlySet<CompanyCheckReason> = new Set(["daily_check_cap", "domain_daily_check_cap", "website_unreadable",
  "model_unavailable", "no_model", "check_failed"]);

/** The latest re-check, as stored on the company's record (`companyRecheck`). */
export type CompanyRecheck = CompanyCheck & { failuresInARow: number; toldOwnerAtIso?: string };

const momentary = (check: Pick<CompanyCheck, "outcome" | "reasons">) =>
  check.outcome !== "approved" && check.reasons.length > 0 && check.reasons.every(reason => MOMENTARY.has(reason));

/** When this approved company is next due: 90 days after its last check, or a day after a momentary failure. */
export function companyRecheckDueAtMs(record: RobotTeamAccessRecord & { companyRecheck?: CompanyRecheck }): number | null {
  if (record.status !== "approved" || record.partnerRole === "technology" || record.companyCheck?.outcome !== "approved") return null;
  const last = record.companyRecheck ?? record.companyCheck;
  const at = Date.parse(String(last.checkedAtIso ?? ""));
  if (!Number.isFinite(at)) return 0;
  return at + (record.companyRecheck && momentary(record.companyRecheck) ? COMPANY_RECHECK_RETRY_MS : COMPANY_RECHECK_AFTER_MS);
}

/**
 * When the re-check next reads every approved company: the earliest one's due time, and at least once an hour, so a
 * company approved or decided again meanwhile waits at most that long (efficiency audit, 2026-12-02: the step read every
 * approved company every five minutes, for a check due every 90 days).
 */
const RECHECK_NEXT_DOC = "company_recheck_next";
const RECHECK_READ_ALL_AT_LEAST_MS = 60 * 60 * 1000;

/**
 * The ops monitor's re-check (`betaOpsMonitor.ts`, step 10): at most three due companies a pass, the longest waiting
 * first; the daily cap still applies. Never changes a company's access. Returns how many were checked. Until the
 * earliest company is due (`RECHECK_NEXT_DOC`), a pass reads one document.
 */
export async function recheckApprovedCompanies(nowMs = Date.now(), deps: CompanyCheckDeps = defaultDeps): Promise<number> {
  if (!db) return 0;
  const store = db;
  const nextRef = store.collection("automationCursors").doc(RECHECK_NEXT_DOC);
  const nextDue = (await nextRef.get()).data()?.next_due_at_ms;
  if (typeof nextDue === "number" && nextDue > nowMs) return 0;
  let readAllAgainAtMs = nowMs + RECHECK_READ_ALL_AT_LEAST_MS;
  const found: Array<{ id: string; record: RobotTeamAccessRecord & { companyRecheck?: CompanyRecheck }; due: number }> = [];
  let after: string | null = null;
  for (let page = 0; page < SWEEP_MAX_PAGES; page += 1) {
    let query = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved").orderBy("__name__").limit(SWEEP_PAGE_SIZE);
    if (after) query = query.startAfter(after);
    const { docs } = await query.get();
    for (const doc of docs) {
      const record = doc.data() as RobotTeamAccessRecord & { companyRecheck?: CompanyRecheck };
      const due = companyRecheckDueAtMs(record);
      if (due === null || typeof record.email !== "string" || accessRecordId(record.email) !== doc.id) continue;
      if (due <= nowMs) found.push({ id: doc.id, record, due });
      else readAllAgainAtMs = Math.min(readAllAgainAtMs, due);
    }
    if (docs.length < SWEEP_PAGE_SIZE) break;
    after = docs[docs.length - 1].id;
  }
  const due = found.sort((a, b) => a.due - b.due).slice(0, RECHECK_PER_PASS);
  // More due than one pass checks: the next pass reads them all again. A company checked now is next due a day on at
  // the soonest, which the hour covers.
  await nextRef.set({ next_due_at_ms: found.length > due.length ? nowMs : readAllAgainAtMs })
    .catch(error => logger.warn({ error }, "Could not record when approved companies are next re-checked; the next pass reads them all"));
  for (const { id, record } of due) {
    const checked = { email: record.email, website: record.website ?? null };
    let check: CompanyCheck;
    try { check = await assessCompany(checked, deps); }
    catch { check = { schemaVersion: COMPANY_CHECK_SCHEMA, checkedAtIso: deps.now().toISOString(), outcome: "needs_owner",
      reasons: ["check_failed"], emailDomain: emailDomain(record.email), website: record.website ?? null }; }
    const told = await store.runTransaction(async (tx) => {
      const ref = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(id);
      const prior = (await tx.get(ref)).data() as (RobotTeamAccessRecord & { companyRecheck?: CompanyRecheck }) | undefined;
      // Decided again, or changed, meanwhile: this check is about a company that no longer stands as it was.
      if (!prior || prior.status !== "approved" || prior.email !== checked.email || (prior.website ?? null) !== checked.website) return null;
      const before = prior.companyRecheck;
      const failuresInARow = check.outcome === "approved" ? 0 : (before && before.outcome !== "approved" ? before.failuresInARow : 0) + 1;
      // Told once per run of failures: on the first failure that is not momentary, or the third momentary one in a row.
      const alreadyTold = Boolean(before?.toldOwnerAtIso) && before!.outcome !== "approved";
      const tell = check.outcome !== "approved" && !alreadyTold
        && (!momentary(check) || failuresInARow >= COMPANY_RECHECK_TELL_AFTER_PASSING_FAILURES);
      const next: CompanyRecheck = { ...check, failuresInARow,
        ...(tell ? { toldOwnerAtIso: check.checkedAtIso } : alreadyTold && check.outcome !== "approved" ? { toldOwnerAtIso: before!.toldOwnerAtIso } : {}) };
      tx.set(ref, { companyRecheck: next }, { merge: true });
      return tell ? next : null;
    });
    if (told) {
      const { notifySlackCompanyRecheck } = await import("./slack");
      await notifySlackCompanyRecheck({ email: record.email, reasons: told.reasons }).catch(() => undefined);
    }
  }
  return due.length;
}
