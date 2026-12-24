/**
 * A deployment company's page and the list of companies (spec 10, owner 2026-11-28: each side should see the other's
 * "profile" and decide in a minute; "proof of past work either w/ blueprint or by themselves" and "which robots it uses";
 * "we can use existing successful platform similar UI/UX"). A marketplace profile as people know it from agency, pro and
 * company pages: a header (mark, name, one checked line), a row of plain stats, what they do, the robots they use, their
 * own past work as small cards, what sites marked on Fullshift, and one button.
 *
 * What is shown, and to whom, is fixed by the offer statement the company published under (`pilotOffers.ts`):
 * - under `deployment-offer-2026-11-28.1`: a site whose job fits sees the name, website, icon and terms; nothing more,
 *   and the company is never listed;
 * - under `deployment-offer-2026-11-28.2`, `deployment-offer-2026-12-01.3`, `deployment-offer-2026-12-01.4`, `deployment-offer-2026-12-15.5` or `deployment-offer-2026-12-16.6` (`pilotOfferStatementLists`): also listed for anyone to see (`/companies`), with
 *   the jobs it takes, where it works, the robots it uses and the past work it enters. Its terms stay for a site whose job
 *   fits: the public page and the list never carry them. Under `.6` alone (owner, 2026-12-16) a person who has described a
 *   job of a kind it takes also sees its terms, through `GET /api/public/job-offers` (`server/utils/publicJobOffers.ts`).
 *
 * Every word a company types here (a robot model, a past-work line) is refused at save when it holds a contact detail or
 * a name (`profileTextProblem`), and read through the same checks again before anyone sees it. A past-work line also
 * goes through the model name check a site's words get (`server/utils/freeTextScreening.ts`) when the company saves it,
 * since the rule-based screening reads no name typed in lower case (E-3, owner 2026-11-29): a name it finds refuses the
 * save, and a line it has not cleared is shown to nobody. No contact detail of a company appears before an
 * introduction, and no site is ever named.
 */
import { containsContactDetails, identifyingDetailsRemoved, removeIdentifyingDetails, removeNamesNotHeld } from "./contactRedaction";
import { OFFER_STATES_NOT_STATED, PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, STATES_NOT_STATED, US_STATE_CODES, US_STATE_NAMES, type OfferJobType,
  type PilotOfferStates } from "./pilotOffers";
import { ROBOT_KINDS, robotKindsOf, type RobotKind } from "./robotKinds";
import { sanitizeStandsBehind, type StandsBehind } from "./standsBehind";
import { POSTING_OPEN } from "./client-env";
import { ROBOT_COMPANIES_LABEL } from "./publicCopy";

/* ------------------------------------------------------------------ what a company adds */

// The kinds of robot (owner, 2026-12-01), in their own small module so the start form's robot preference reads them without
// this file's screening (`robotKinds.ts`); every name is still exported from here.
export { ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, isRobotKind, robotKindsOf, robotKindsShown, type RobotKind } from "./robotKinds";
/**
 * The robots one deployment offer uses (owner, 2026-12-01): each offer says its own (`robotKinds` on the offer's own
 * fields: offer 1's at the record's top level, offers 2 and 3 in `moreOffers`). An offer saved before offers had their own
 * reads the company's robots as they were saved for all its offers (`robots.kinds`), so no saved robot is lost. Kept in
 * one place: a site's robot preference is matched against it (owner, 2026-12-01; `offerRobotsForFit`, `pilotOfferFit`).
 */
export function offerRobotKinds(offer: { robotKinds?: unknown } | null | undefined, companyRobots?: unknown): RobotKind[] {
  if (offer && Array.isArray(offer.robotKinds)) return robotKindsOf(offer.robotKinds);
  const company = companyRobots && typeof companyRobots === "object" ? (companyRobots as { kinds?: unknown }).kinds : undefined;
  return robotKindsOf(company);
}
export const ROBOT_MODELS_MAX = 5;
export const ROBOT_MODEL_MAX_CHARS = 40;
/** Up to 20 past deployments (owner, 2026-12-16: deployments done outside Fullshift, each one the customer may confirm). */
export const PAST_WORK_MAX = 20;
export const PAST_WORK_LINE_MAX_CHARS = 120;
export const PAST_WORK_URL_MAX_CHARS = 300;
/** The earliest year a past job may carry: a four-digit year, and none in the future (`pastWorkYearOk`). */
export const PAST_WORK_YEAR_MIN = 1900;

export interface OfferRobots { kinds: RobotKind[]; models: string[] }
/** How long a past deployment ran, in whole months (owner, 2026-12-16), when the company says. */
export const PAST_WORK_MONTHS_MAX = 600;
/**
 * One past deployment. `months` (how long it ran) and `running` (still running) are kept only when set, so every entry
 * stored before 2026-12-16 reads as it did. Further facts may be added later the same way: optional keys only.
 */
export interface PastWorkEntry { kind: OfferJobType; robot: RobotKind; year: number; line: string; url: string | null;
  months?: number; running?: true }

export const pastWorkMonthsOk = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= PAST_WORK_MONTHS_MAX;

/** The future starts after the latest calendar year anywhere on Earth (UTC+14), so a company's own 1 January is taken. */
export const pastWorkYearOk = (year: unknown, now: Date = new Date()): year is number =>
  typeof year === "number" && Number.isInteger(year) && year >= PAST_WORK_YEAR_MIN
  && year <= new Date(now.getTime() + 14 * 60 * 60 * 1000).getUTCFullYear();

const hostWithoutWww = (host: string) => host.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

/**
 * A past job's link as stored, or null: an https address without credentials, at most 300 characters, on the company's
 * own website's host (`www.` ignored), the own-host rule of the booking link (`acceptedBookingUrl`) without its list of
 * calendar services.
 */
export function acceptedOwnSiteUrl(value: unknown, website: unknown): string | null {
  if (typeof value !== "string") return null;
  const typed = value.trim();
  if (!typed || typed.length > PAST_WORK_URL_MAX_CHARS) return null;
  let url: URL;
  try { url = new URL(typed); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
  if (typeof website !== "string" || !website.trim()) return null;
  let own: string;
  try { own = hostWithoutWww(new URL(/^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`).hostname); }
  catch { return null; }
  return own && hostWithoutWww(url.hostname) === own ? url.href : null;
}

/** Who the company is, from its approved record: its own name may be in its words; its person's name and email never. */
export interface CompanyIdentity { company: string | null; person: string | null; email: string | null }

const STATE_WORDS = new RegExp(`\\b(?:${Object.values(US_STATE_NAMES).map(name => name.replace(/ /g, "\\s+")).join("|")})\\b`, "g");

/**
 * Why a company's own words may not be shown, or null when they may: `contact` when they hold an email address, a phone
 * number, a link, a handle, or its own person's name or email (`containsContactDetails`, `identifyingDetailsRemoved`);
 * `name` when, for a past-work line (`names: true`), they hold a name the screening reads as a person's, a business's
 * or a brand's (`removeNamesNotHeld`), other than the company's own name and a US state. A robot model is a brand's
 * name by nature, so its field is checked for contact details only.
 */
export function profileTextProblem(text: string, identity: CompanyIdentity, options: { names: boolean }): "contact" | "name" | null {
  if (containsContactDetails(text)) return "contact";
  // A street address or place written out, whoever's it is.
  if (identifyingDetailsRemoved(text, { names: [], addresses: [], contacts: [] })) return "contact";
  // The company's own name first, so a word it shares with its person's name ("Smith Robotics", "Jo Smith") is its name.
  const own = profileTextForNameCheck(text, identity);
  const held = { names: [identity.person], people: [identity.person], contacts: [identity.email], addresses: [] };
  if (identifyingDetailsRemoved(own, held)) return "contact";
  if (!options.names) return null;
  const plain = own.replace(STATE_WORDS, "somewhere");
  return removeNamesNotHeld(plain) !== plain ? "name" : null;
}

/**
 * A company's own words with its own name read as "the company" (`removeIdentifyingDetails`, `nameAs: "company"`): what
 * the screening reads for a name, and what the model name check over a past-work line reads (E-3, owner 2026-11-29),
 * so the company's own name is never taken for a customer's.
 */
export function profileTextForNameCheck(text: string, identity: CompanyIdentity): string {
  return identity.company ? removeIdentifyingDetails(text, { names: [identity.company], organisations: [identity.company],
    addresses: [], contacts: [] }, { nameAs: "company" }) : text;
}

/** Each refusal at save, in one plain sentence. */
export const PROFILE_REFUSALS = ["profile_contact", "profile_name", "past_work_link"] as const;
export type ProfileRefusal = (typeof PROFILE_REFUSALS)[number];
export const PROFILE_REFUSAL_SENTENCES: Readonly<Record<ProfileRefusal, string>> = {
  profile_contact: "Leave out email addresses, phone numbers, links and people's names: a site gets your contact details only once you both agree to meet.",
  profile_name: "Leave out the names of customers, people and brands in your past work: say what the job was, not who it was for.",
  past_work_link: "Use an https link on your own website for past work.",
};
export const PAST_WORK_YEAR_REFUSED = "Enter each past job's year as four digits, not in the future.";
/**
 * After a save whose past-work line the model name check could not read (it did not answer, or the company's daily
 * limit was reached): the rest is saved, and the line is not shown until a later save checks it (E-3, owner 2026-11-29).
 */
export const PAST_WORK_NOT_CHECKED = "We could not check a past-work line for names just now, so it is not shown yet. Save again later to check it.";
export const PAST_WORK_TOO_MANY = `Add at most ${PAST_WORK_MAX} past jobs.`;
export const ROBOTS_REFUSED = `Choose robots from the list, with at most ${ROBOT_MODELS_MAX} model names of ${ROBOT_MODEL_MAX_CHARS} characters each.`;
export const PAST_WORK_REFUSED = `Give each past job its kind, robot and year, and one line of at most ${PAST_WORK_LINE_MAX_CHARS} characters.`;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);
const cleanLine = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Only well-formed robots; anything else is empty. */
export function sanitizeOfferRobots(value: unknown): OfferRobots {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const models = Array.isArray(raw.models) ? [...new Set(raw.models.map(model => cleanLine(model, ROBOT_MODEL_MAX_CHARS)).filter(Boolean))]
    .slice(0, ROBOT_MODELS_MAX) : [];
  return { kinds: robotKindsOf(raw.kinds), models };
}

/** Only well-formed past jobs, at most `PAST_WORK_MAX`; anything else is left out. The optional facts only when set. */
export function sanitizePastWork(value: unknown, now: Date = new Date()): PastWorkEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const line = cleanLine(raw.line, PAST_WORK_LINE_MAX_CHARS);
    if (!isOneOf(PILOT_OFFER_JOB_TYPES, raw.kind) || !isOneOf(ROBOT_KINDS, raw.robot) || !pastWorkYearOk(raw.year, now) || !line) return [];
    return [{ kind: raw.kind, robot: raw.robot, year: raw.year, line,
      url: typeof raw.url === "string" && /^https:\/\//.test(raw.url) && raw.url.length <= PAST_WORK_URL_MAX_CHARS ? raw.url : null,
      ...(pastWorkMonthsOk(raw.months) ? { months: raw.months } : {}), ...(raw.running === true ? { running: true as const } : {}) }];
  }).slice(0, PAST_WORK_MAX);
}

/* ------------------------------------------------------------------ what a page shows */

/** What sites marked on Fullshift for one company, across every job: numbers only, never a job, a place or a date. */
import { sanitizeDeploymentHistory, type DeploymentStatus } from "./finalTerms";
import { MIN_ANSWERS_SHOWN, type CountOf } from "./deploymentRecord";
export interface OnBlueprintCounts { introductions: number; visits: number; deployments: number }

/**
 * A company's record on Fullshift (spec 2026-12-09, "A company's record"): counts and a status per deployment, from what both
 * sides pressed, never checked by Fullshift. Built on the server (`server/utils/companyProfiles.ts`, `companyRecordOf`).
 */
export { DEPLOYMENT_STATUSES, isDeploymentStatus, type DeploymentStatus } from "./finalTerms";
export const DEPLOYMENT_STATUS_LABELS: Readonly<Record<DeploymentStatus, string>> = { agreed: "Agreed", robots_on_site: "Robots on site",
  doing_the_job: "Doing the job", finished_as_agreed: "Finished as agreed", stopped_early: "Stopped early", stopped: "Stopped" };
/**
 * `meetings` and `visits` as "On Fullshift" counts them; the rest over the deployments both sides agreed on Fullshift.
 * `typicalDaysToWorking` only once three deployments have it; each `CountOf` only once `MIN_ANSWERS_SHOWN` sites answered.
 */
export interface CompanyRecord { meetings: number; visits: number; deployments: number; reachedWorking: number; workingPast90: number;
  finishedAsAgreed: number; stoppedEarly: number; typicalDaysToWorking?: number; successRuleMet?: CountOf; wouldWorkAgain?: CountOf }
export const COMPANY_RECORD_HEADING = "Track record on Fullshift";
export const COMPANY_RECORD_NOTE = "Fullshift's record of what both sides pressed. Fullshift has not checked how any deployment went.";

const RECORD_NUMBERS = ["meetings", "visits", "deployments", "reachedWorking", "workingPast90", "finishedAsAgreed", "stoppedEarly"] as const;
const wholeCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const countOf = (value: unknown): CountOf | null => {
  if (!value || typeof value !== "object") return null;
  const { n, m } = value as Record<string, unknown>;
  return wholeCount(n) && wholeCount(m) && n <= m && m >= MIN_ANSWERS_SHOWN ? { n, m } : null;
};

/** Only the record's own fields; a number that is not a whole count reads 0 (or is left out), a count under three answers is dropped. Never throws. */
export function sanitizeCompanyRecord(value: unknown): CompanyRecord {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const numbers = Object.fromEntries(RECORD_NUMBERS.map(key => [key, wholeCount(raw[key]) ? raw[key] : 0])) as Record<(typeof RECORD_NUMBERS)[number], number>;
  const successRuleMet = countOf(raw.successRuleMet), wouldWorkAgain = countOf(raw.wouldWorkAgain);
  return { ...numbers, ...(wholeCount(raw.typicalDaysToWorking) ? { typicalDaysToWorking: raw.typicalDaysToWorking } : {}),
    ...(successRuleMet ? { successRuleMet } : {}), ...(wouldWorkAgain ? { wouldWorkAgain } : {}) };
}

/**
 * The company on its page. `listed`: published under the statement that lists it (`.2`), so the stats, robots, past work
 * and counts are here; a company under `.1` has its header only (and, for a site whose job fits, its terms beside it).
 */
export interface CompanyProfileView {
  name: string;
  /** The website's origin, as a site reads it beside an offer (`applicantWebsiteOrigin`). */
  website: string | null;
  /** The approval matched its work email to its website's domain (`companyDomainChecked`). */
  domainChecked: boolean;
  /** The icon's address on Fullshift, never the company's server; absent: initials. */
  markUrl?: string;
  listed: boolean;
  kinds?: OfferJobType[];
  states?: PilotOfferStates;
  robots?: OfferRobots;
  pastWork?: PastWorkEntry[];
  /** The company's own standing statements, under a statement in force; `{}` when nothing may be shown (`standsBehind.ts`). */
  standsBehind: StandsBehind;
  /**
   * The company's record on Fullshift (spec 2026-12-09), present only where the server counted it: never on a header-only
   * profile, nor when its deployments could not be read. A zero in it means "counted, and there were none".
   */
  record?: CompanyRecord;
  onBlueprint?: OnBlueprintCounts;
  /** Deployments agreed on Fullshift under both statements (owner, 2026-12-08): never anything of the site. */
  deployments?: import("./finalTerms").DeploymentHistory;
}

/** One card in the list: exactly what the card shows, and the page's address. */
export interface CompanyCard {
  slug: string;
  name: string;
  markUrl?: string;
  kinds: OfferJobType[];
  robots: RobotKind[];
  states: PilotOfferStates;
  /** Introductions on Fullshift that stand; absent when there are none. */
  introductions?: number;
  /** The company's own standing statements, under a statement in force; `{}` when nothing may be shown (`standsBehind.ts`). */
  standsBehind: StandsBehind;
}
export interface CompanyListPage { companies: CompanyCard[]; total: number; nextPage: number | null }

/** A public page's address part (`companySlug.ts`, a file of its own so `/post` can use it without this file). */
import { COMPANY_SLUG } from "./companySlug";
export { COMPANY_SLUG };
export const companyPagePath = (slug: string) => `/companies/${slug}`;
export const COMPANIES_PATH = "/companies";
export const COMPANIES_PAGE_SIZE = 24;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isMarkUrl = (value: unknown): value is string => typeof value === "string" && /^\/api\/[\w/%.-]+\?v=[a-f0-9]{64}$/.test(value);
const statesOf = (value: unknown): PilotOfferStates | null => value === "all_us" || value === OFFER_STATES_NOT_STATED ? value
  : Array.isArray(value) && value.length && value.every(code => US_STATE_CODES.includes(String(code))) ? value as string[] : null;
const kindsOf = (value: unknown): OfferJobType[] =>
  Array.isArray(value) ? value.filter((kind): kind is OfferJobType => isOneOf(PILOT_OFFER_JOB_TYPES, kind)) : [];

/** A cheap shape check for a company's page; anything else is null and never shown. */
export function sanitizeCompanyProfile(value: unknown): CompanyProfileView | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, any>;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  const base: CompanyProfileView = { name: raw.name.trim(), website: typeof raw.website === "string" && /^https?:\/\//.test(raw.website)
    ? raw.website : null, domainChecked: raw.domainChecked === true, listed: false,
    ...(isMarkUrl(raw.markUrl) ? { markUrl: raw.markUrl } : {}), standsBehind: sanitizeStandsBehind(raw.standsBehind) };
  if (raw.listed !== true) return base;
  // A record only where one was sent as an object: an older server sends none, and a missing record is never read as zeros.
  const record = raw.record && typeof raw.record === "object" && !Array.isArray(raw.record) ? sanitizeCompanyRecord(raw.record) : null;
  const counts = raw.onBlueprint;
  return { ...base, listed: true, kinds: kindsOf(raw.kinds), states: statesOf(raw.states) ?? "all_us",
    robots: sanitizeOfferRobots(raw.robots), pastWork: sanitizePastWork(raw.pastWork),
    // Only counts that were sent whole: a missing or malformed "On Fullshift" is left out, never read as zeros (spec 2026-12-09).
    ...(counts && typeof counts === "object" && isCount(counts.introductions) && isCount(counts.visits) && isCount(counts.deployments)
      ? { onBlueprint: { introductions: counts.introductions, visits: counts.visits, deployments: counts.deployments } } : {}),
    ...(sanitizeDeploymentHistory(raw.deployments) ? { deployments: sanitizeDeploymentHistory(raw.deployments)! } : {}),
    ...(record ? { record } : {}) };
}

/** A cheap shape check for one page of the list. */
export function sanitizeCompanyList(value: unknown): CompanyListPage | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as Record<string, unknown>).companies)) return null;
  const raw = value as { companies: unknown[]; total?: unknown; nextPage?: unknown };
  const companies = raw.companies.flatMap((item): CompanyCard[] => {
    if (!item || typeof item !== "object") return [];
    const card = item as Record<string, any>;
    const states = statesOf(card.states);
    if (typeof card.slug !== "string" || !COMPANY_SLUG.test(card.slug) || typeof card.name !== "string" || !card.name.trim() || !states) return [];
    return [{ slug: card.slug, name: card.name.trim(), kinds: kindsOf(card.kinds), states,
      robots: Array.isArray(card.robots) ? card.robots.filter((kind: unknown): kind is RobotKind => isOneOf(ROBOT_KINDS, kind)) : [],
      ...(isMarkUrl(card.markUrl) ? { markUrl: card.markUrl } : {}),
      ...(isCount(card.introductions) && card.introductions > 0 ? { introductions: card.introductions } : {}),
      standsBehind: sanitizeStandsBehind(card.standsBehind) }];
  });
  return { companies, total: isCount(raw.total) ? raw.total : companies.length,
    nextPage: isCount(raw.nextPage) ? raw.nextPage : null };
}

/* ------------------------------------------------------------------ the words */

/**
 * The page's heading, tab title and the list's name: the words of the header and footer link to it (site audit,
 * 2026-12-17), so a visitor lands on the page the link named.
 */
export const COMPANIES_TITLE = ROBOT_COMPANIES_LABEL;
/** Owner, 2026-12-16 (the approved mockup's lead, without "AI robots", which the public claims guard keeps to "companies
 * that deploy AI robots"). The page also lists companies not on Fullshift yet, so nothing here says every one is approved. */
export const COMPANIES_LEAD = "Companies that put robots to work at sites. See who takes your kind of job and what they charge.";
export const COMPANIES_SEO_DESCRIPTION = "Robot deployment companies that put robots to work at sites: the jobs each one takes, "
  + "where it works and the robots it uses, and companies not on Fullshift yet.";
/** When no listed company matches (owner, 2026-12-16): the list of companies not on Fullshift yet still shows below.
 * The first part of the line under the filters (2026-12-17), so it carries no full stop. */
export const COMPANIES_EMPTY = "No approved company is listed for this yet";
/** Before the apply link, on a line of its own under the site's actions, so a site can tell the link is for deployment
 * companies (owner, 2026-12-16: "can we also make it more obvious 'access to jobs' is for deployment companies? like
 * Deploy robots? ________ or something"). */
export const COMPANIES_APPLY_LEAD = "Deploy robots?";
export const COMPANIES_APPLY_LINK = "Request access";
export const COMPANIES_APPLY_HREF = "/jobs#partner-application";
export const COMPANIES_NONE_MATCH = "No company matches these filters.";
export const COMPANIES_CLEAR_FILTERS = "Clear filters";
export const COMPANIES_MORE = "Show more";
export const COMPANIES_LOAD_FAILED = "The list could not be loaded. Reload the page to try again.";
export const COMPANY_CARD_OPEN = "See company";
export const FILTER_KIND_LABEL = "Kind of job";
export const FILTER_ROBOT_LABEL = "Robot";
export const FILTER_STATE_LABEL = "State";
export const FILTER_ANY = "Any";
/** The robot filter's closed disclosure (site audit, 2026-12-17): a site knows its job and its state before its robot. */
export const FILTER_MORE = "More filters";
/** On the disclosure's summary while a filter inside it is set, so a closed one never narrows the list unseen. */
export const filterMoreOn = (count: number) => `${count} ${count === 1 ? "filter" : "filters"} on`;
export const companiesCount = (total: number) => `${total} ${total === 1 ? "company" : "companies"}`;
/**
 * The line under the filters (site audit, 2026-12-17) that keeps the two lists apart: companies with an offer on
 * Fullshift, then those read from their own websites. Never "0 companies" (2026-12-06 redesign): with none listed the
 * line opens with `COMPANIES_EMPTY` instead, and with none read the second part is left out.
 */
export const companiesOnFullshift = (total: number) => `${companiesCount(total)} on Fullshift`;
export const notJoinedCount = (count: number) => `${count} not on Fullshift yet`;

/** The "For your job" bar (owner, 2026-12-16): the described job's numbers, or one quiet line asking for them. */
export const FOR_YOUR_JOB = "For your job";
export const FOR_YOUR_JOB_CHANGE = "Change";
export const FOR_YOUR_JOB_EXAMPLE = "Example numbers";
export const FOR_YOUR_JOB_TODAY = "Today:";
export const FOR_YOUR_JOB_PRIVATE = "Companies don’t see the pay you enter here.";
export const FOR_YOUR_JOB_NONE = "Describe your job to see each company's rate and what it would save you.";
export const FOR_YOUR_JOB_DESCRIBE = "Describe your job";
/** Under the grid when rates show. */
export const COMPANIES_RATES_NOTE = "Rates are each company's own terms, not a quote. Fullshift does not check them.";

/** The second section (owner, 2026-12-16): companies not on Fullshift yet, from the checked reference list. */
export const NOT_JOINED_TITLE = "Not on Fullshift yet";
export const notJoinedIntro = (kindChosen: boolean) => `These companies say on their own websites that they ${kindChosen
  ? "take this kind of job" : "do jobs like these"}. They have not joined Fullshift, so you cannot ask to meet them here.`;
/**
 * With a state picked (owner, 2026-12-16): the list is not filtered by state, since the reference list holds nothing on
 * where these companies work, so the intro says so. "the District of Columbia" for DC; every other state by its name.
 */
export const notJoinedStateLine = (stateCode: string) => {
  const name = US_STATE_NAMES[stateCode];
  if (!name) return null;
  return `We have not checked whether they work in ${stateCode === "DC" ? `the ${name}` : name}.`;
};
export const NOT_JOINED_NONE = "None of the companies we checked says it takes this kind of job.";
export const NOT_JOINED_WEBSITE = "Its website";
export const NOT_JOINED_CLAIM = "Is this your company? Request access";
export const notJoinedFoot = (checkedIso: string) => `From each company's own website, read ${checkedIso}. No estimate is shown `
  + "where a company publishes no rate.";

/** The header's one checked line: only what the approval checked (`server/utils/companyCheck.ts`). */
export const APPROVED_LINE = "Approved by Fullshift";
export const DOMAIN_CHECKED_LINE = "Work email on this website's domain";

export const STAT_JOBS_LABEL = "Jobs it takes";
export const STAT_WHERE_LABEL = "Where it works";
export const STAT_ROBOTS_LABEL = "Robots it uses";
export const WHAT_THEY_DO_HEADING = "What they do";
export const ROBOT_MODELS_LABEL = "Models";
export const THEIR_WORK_HEADING = "Their own work";
export const THEIR_WORK_CLAIM = "The company's own claim. Fullshift has not checked it.";
export const THEIR_WORK_NONE = "No past work added yet.";
export const PAST_WORK_LINK_LABEL = "On their website";
export const ON_BLUEPRINT_HEADING = "On Fullshift";
/** Introductions are read from Fullshift's records; visits and deployments are what sites marked (owner-approved, J-20). */
export const ON_BLUEPRINT_NOTE = "Agreed to meet: from Fullshift's records. Site visits and deployments: as sites marked them.";
export const ON_BLUEPRINT_NONE = "Not agreed to meet a site on Fullshift yet.";
export const introductionsLine = (count: number) => count === 1 ? "Agreed to meet a site on 1 job" : `Agreed to meet sites on ${count} jobs`;
export const visitsLine = (count: number) => `${count} ${count === 1 ? "site visit" : "site visits"}`;
export const deploymentsLine = (count: number) => `${count} ${count === 1 ? "deployment" : "deployments"} agreed`;
/** The list card's one short line, only when there is anything to say. */
export const cardOnBlueprintLine = (count: number) => count === 1 ? "Agreed to meet a site on 1 Fullshift job" : `Agreed to meet sites on ${count} Fullshift jobs`;
/** The lines of "On Fullshift", each only when its number is at least one; none at all says so. */
export function onBlueprintLines(counts: OnBlueprintCounts): string[] {
  return [counts.introductions > 0 ? introductionsLine(counts.introductions) : null,
    counts.visits > 0 ? visitsLine(counts.visits) : null,
    counts.deployments > 0 ? deploymentsLine(counts.deployments) : null].filter((line): line is string => Boolean(line));
}

/** The site's own page: the way back to its job. */
export const BACK_TO_JOB = "Back to your job";
export const COMPANY_PROFILE_LOAD_FAILED = "This company's page could not be loaded. Go back to your job and try again.";
/** The public page's one button goes to the start page. */
export const PUBLIC_PROFILE_LINE = POSTING_OPEN ? "Post your job. Companies whose offer fits it can be asked from your job page."
  : "Check your job, and ask for an email when a company could help.";
export const COMPANY_NOT_FOUND = "This company page does not exist.";
export const COMPANY_PAGE_LOAD_FAILED = "This company's page could not be loaded. Reload the page to try again.";

export const jobKindLabel = (kind: OfferJobType) => PILOT_OFFER_JOB_TYPE_LABELS[kind];
const listInWords = (items: readonly string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";
/** Where a company works, short: "Every US state", "Texas", "Ohio, Michigan and Indiana", "Ohio, Michigan +3". */
export function statesShort(states: PilotOfferStates, shown = 3): string {
  if (states === "all_us") return "Every US state";
  // No offer of the company says where it works (first-yes design, 2026-12-14).
  if (states === OFFER_STATES_NOT_STATED) return STATES_NOT_STATED;
  const names = states.map(code => US_STATE_NAMES[code] ?? code);
  return names.length <= shown ? listInWords(names) : `${names.slice(0, shown - 1).join(", ")} +${names.length - (shown - 1)}`;
}
/** Up to `shown` items, then "+N". */
export function firstFew<T>(items: readonly T[], shown = 3): { items: T[]; more: number } {
  return { items: items.slice(0, shown), more: Math.max(0, items.length - shown) };
}
