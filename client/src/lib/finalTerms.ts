/**
 * Final terms after two sides meet (owner, 2026-12-08: "i dont want to charge at all yet - but i want the process of
 * piloting/deploying to be made much more streamlined and reduce friction through our platform - so money doesnt need to
 * go through us - but we should have the option of basically everything else").
 *
 * Once a site and a deployment company have agreed to meet on a job, the company can send its final terms from its job
 * page; the site agrees, asks for a change or says it is not going ahead; once agreed, either side marks the deployment
 * as running. Every figure is the company's own, typed once; money goes between the two sides, never through Fullshift,
 * and Fullshift states no price of its own. The terms reuse the deployment offer's own shapes (`pilotOffers.ts`): what
 * the site pays (`sitePays`), what it provides, and what comes after the first stage. Keys avoid the words the payload
 * price guard reads (`scripts/qa/price-statements.ts`).
 *
 * The code keeps "introduction" and "pilot" in names; the pages say "meet" and "deployment".
 */
import {
  CHARGE_MODEL_LABELS, CHARGE_MODELS, usdInWords, type ChargeModel,
} from "./companyResponses";
import {
  SITE_PROVIDES, SITE_PROVIDES_LABELS, fleetRatesInWords, isPilotSitePays, sanitizeFleet, sitePaysInWords, sitePaysMoreLines,
  PAYS_BY_ROBOT, type FleetRobot, type OfferJobType, type PilotSitePays, type SiteProvides,
} from "./pilotOffers";
import type { ShiftRecord, ShiftSharing } from "./deploymentShifts";
import type { OutcomeState } from "./jobOutcomeStates";
import type { Problem, ReviewView, StoppedEarlyReason, StoppedEnding } from "./deploymentRecord";
import { IF_IT_STOPS_LABEL, ifItStopsText, sanitizeIfItStops, type IfItStops } from "./ifItStops";
import { calendarDateInWords, momentInWords } from "./dateWords";

/* --------------------------------------------------------------------------------------------- statements */

/** Beside "Send final terms" (owner approved the wording, 2026-12-08). Changing a word means a new version. */
export const FINAL_TERMS_COMPANY_STATEMENT_VERSION = "final-terms-company-2026-12-08.1";
export const FINAL_TERMS_COMPANY_STATEMENT = "By pressing Send final terms, you offer these terms to the site as your own. "
  + "Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes "
  + "directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this "
  + "deployment by kind of job, length, robots and how it went, never with the site's name, place or contact details.";
/**
 * `.2` (spec 2026-12-09, drafted for the owner): `.1` with how a deployment ended and each side's reason, and the end
 * questions. The form shows and records it from now on; `.1` stays for the terms sent under it.
 */
export const FINAL_TERMS_COMPANY_STATEMENT_2_VERSION = "final-terms-company-2026-12-09.2";
export const FINAL_TERMS_COMPANY_STATEMENT_2 = "By pressing Send final terms, you offer these terms to the site as your own. "
  + "Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes "
  + "directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this "
  + "deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and "
  + "the reason each of you recorded, never with the site's name, place or contact details. When it stops or its agreed "
  + "length ends, we ask each of you how it went. Once three sites have answered, your page shows how many said the success "
  + "rule was met and how many said they would work with you again.";
/** Owner, 2026-12-29. Only the name changes. Earlier acceptances and presses from older pages keep their own words. */
export const FINAL_TERMS_COMPANY_STATEMENT_3_VERSION = "final-terms-company-2026-12-29.3";
export const FINAL_TERMS_COMPANY_STATEMENT_3 = "By pressing Send final terms, you offer these terms to the site as your own. "
  + "Fullshift is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes "
  + "directly between you and the site. If the site agrees, Fullshift records it, and your Fullshift page may list this "
  + "deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and "
  + "the reason each of you recorded, never with the site's name, place or contact details. When it stops or its agreed "
  + "length ends, we ask each of you how it went. Once three sites have answered, your page shows how many said the success "
  + "rule was met and how many said they would work with you again.";
export const FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION = FINAL_TERMS_COMPANY_STATEMENT_3_VERSION;
/** The versions a company's press may carry (owner, 2026-12-08); a wording change adds one. */
export const FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE = [FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION,
  FINAL_TERMS_COMPANY_STATEMENT_3_VERSION] as const;
/** The versions whose words say the company's page may list the deployment. */
export const FINAL_TERMS_COMPANY_LISTING_VERSIONS: readonly string[] = [FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION,
  FINAL_TERMS_COMPANY_STATEMENT_3_VERSION];
export const FINAL_TERMS_COMPANY_STATEMENT_TEXTS: Readonly<Record<string, string>> = {
  [FINAL_TERMS_COMPANY_STATEMENT_VERSION]: FINAL_TERMS_COMPANY_STATEMENT,
  [FINAL_TERMS_COMPANY_STATEMENT_2_VERSION]: FINAL_TERMS_COMPANY_STATEMENT_2,
  [FINAL_TERMS_COMPANY_STATEMENT_3_VERSION]: FINAL_TERMS_COMPANY_STATEMENT_3 };

/** Beside "Agree to these terms" (owner approved the wording, 2026-12-08); `company` is the company's display name. */
export const FINAL_TERMS_SITE_STATEMENT_VERSION = "final-terms-site-2026-12-08.1";
export const finalTermsSiteStatement = (company: string) => `By pressing Agree to these terms, you record that you agree these `
  + `terms with ${company}. They are ${company}'s own terms: Blueprint is not a party to them, does not check or guarantee `
  + `them, and charges nothing. Any payment goes directly between you and ${company}. If you also sign a contract with `
  + `${company}, that contract governs. ${company}'s Blueprint page may list this deployment by kind of job, length, robots `
  + `and how it went, never with your name, place or contact details, and companies reading your later jobs see how many `
  + `deployments you have agreed through Blueprint, never with whom.`;
/** `.2` (spec 2026-12-09): `.1` with how a deployment ended and the end questions. */
export const FINAL_TERMS_SITE_STATEMENT_2_VERSION = "final-terms-site-2026-12-09.2";
export const finalTermsSiteStatement2 = (company: string) => `By pressing Agree to these terms, you record that you agree these `
  + `terms with ${company}. They are ${company}'s own terms: Blueprint is not a party to them, does not check or guarantee `
  + `them, and charges nothing. Any payment goes directly between you and ${company}. If you also sign a contract with `
  + `${company}, that contract governs. ${company}'s Blueprint page may list this deployment by kind of job, length, robots `
  + `and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never `
  + `with your name, place or contact details, and companies reading your later jobs see how many deployments you have `
  + `agreed through Blueprint, never with whom. When it stops or its agreed length ends, we ask each of `
  + `you how it went.`;
/** The original offer does not cover ending reports. New views of such offers change the name only. */
export const FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION = "final-terms-site-2026-12-29.1";
export const finalTermsOriginalFullshift = (company: string) => `By pressing Agree to these terms, you record that you agree these `
  + `terms with ${company}. They are ${company}'s own terms: Fullshift is not a party to them, does not check or guarantee `
  + `them, and charges nothing. Any payment goes directly between you and ${company}. If you also sign a contract with `
  + `${company}, that contract governs. ${company}'s Fullshift page may list this deployment by kind of job, length, robots `
  + `and how it went, never with your name, place or contact details, and companies reading your later jobs see how many `
  + `deployments you have agreed through Fullshift, never with whom.`;
/** Owner, 2026-12-29. Change our name in the statement, never in the deployment company's name. */
export const FINAL_TERMS_SITE_STATEMENT_3_VERSION = "final-terms-site-2026-12-29.3";
export const finalTermsSiteStatement3 = (company: string) => `By pressing Agree to these terms, you record that you agree these `
  + `terms with ${company}. They are ${company}'s own terms: Fullshift is not a party to them, does not check or guarantee `
  + `them, and charges nothing. Any payment goes directly between you and ${company}. If you also sign a contract with `
  + `${company}, that contract governs. ${company}'s Fullshift page may list this deployment by kind of job, length, robots `
  + `and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never `
  + `with your name, place or contact details, and companies reading your later jobs see how many deployments you have `
  + `agreed through Fullshift, never with whom. When it stops or its agreed length ends, we ask each of `
  + `you how it went.`;
export const FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION = FINAL_TERMS_SITE_STATEMENT_3_VERSION;
export const FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE = [FINAL_TERMS_SITE_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
  FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION] as const;
export const FINAL_TERMS_SITE_LISTING_VERSIONS: readonly string[] = [FINAL_TERMS_SITE_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
  FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, FINAL_TERMS_SITE_STATEMENT_3_VERSION];
const FINAL_TERMS_SITE_STATEMENTS: Readonly<Record<string, (company: string) => string>> = {
  [FINAL_TERMS_SITE_STATEMENT_VERSION]: finalTermsSiteStatement, [FINAL_TERMS_SITE_STATEMENT_2_VERSION]: finalTermsSiteStatement2,
  [FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION]: finalTermsOriginalFullshift, [FINAL_TERMS_SITE_STATEMENT_3_VERSION]: finalTermsSiteStatement3 };
/** The site statement of a version, for a company's display name; null for an unknown version. */
export function finalTermsSiteStatementFor(version: string, company: string): string | null {
  return Object.prototype.hasOwnProperty.call(FINAL_TERMS_SITE_STATEMENTS, version) ? FINAL_TERMS_SITE_STATEMENTS[version](company) : null;
}

/**
 * The site statement that pairs with the company statement a version was sent under: terms sent under the company's `.1`
 * keep their original scope under the Fullshift name. Offers that already cover endings use the current statement.
 */
export const finalTermsSiteStatementVersionFor = (companyVersion: unknown): string =>
  companyVersion === FINAL_TERMS_COMPANY_STATEMENT_VERSION ? FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION : FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION;

/**
 * The statement a page shows and its press sends: `statementVersionNow` when the server gives it, else `statementVersion`.
 * `statementVersion` stays at each side's `.1`, the words a page loaded before `statementVersionNow` existed shows.
 */
export const finalTermsStatementShown = (data: { statementVersion: string; statementVersionNow?: string }): string =>
  data.statementVersionNow ?? data.statementVersion;

export const isFinalTermsCompanyStatementVersion = (value: unknown): value is string =>
  typeof value === "string" && (FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE as readonly string[]).includes(value);
export const isFinalTermsSiteStatementVersion = (value: unknown): value is string =>
  typeof value === "string" && (FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE as readonly string[]).includes(value);

/** A deployment is listed (company page, counts) only when both sides pressed under wording that says so. */
export const finalTermsListable = (companyVersion: unknown, siteVersion: unknown): boolean =>
  typeof companyVersion === "string" && FINAL_TERMS_COMPANY_LISTING_VERSIONS.includes(companyVersion)
  && typeof siteVersion === "string" && FINAL_TERMS_SITE_LISTING_VERSIONS.includes(siteVersion);

/** Both sides pressed under words that cover the ending, each side's reason and the end questions (`.2` or `.3`). */
export const finalTermsShowsEnding = (companyVersion: unknown, siteVersion: unknown): boolean =>
  (companyVersion === FINAL_TERMS_COMPANY_STATEMENT_2_VERSION || companyVersion === FINAL_TERMS_COMPANY_STATEMENT_3_VERSION)
  && (siteVersion === FINAL_TERMS_SITE_STATEMENT_2_VERSION || siteVersion === FINAL_TERMS_SITE_STATEMENT_3_VERSION);

/* ------------------------------------------------------------------------------------------------ terms */

export const FINAL_TERMS_TEXT_MAX = 1000;
export const FINAL_TERMS_ROBOT_NAME_MAX = 120;
export const FINAL_TERMS_ROBOTS_MIN = 1;
export const FINAL_TERMS_ROBOTS_MAX = 50;
export const FINAL_TERMS_WEEKS_MIN = 1;
export const FINAL_TERMS_WEEKS_MAX = 156;
export const FINAL_TERMS_URL_MAX = 300;
export const FINAL_TERMS_MAX_VERSIONS = 20;

export interface FinalTerms {
  /** YYYY-MM-DD. */
  startDate: string;
  /** Length: an end date (not before the start), or a number of weeks; exactly one. */
  endDate?: string;
  weeks?: number;
  robots: { count: number; which: string };
  work: string;
  successRule: string;
  siteProvides: SiteProvides[];
  /** The company's own figure: nothing, or an amount or range, or its robots' own rates (`fleet`). */
  sitePays: PilotSitePays;
  fleet?: FleetRobot[];
  afterPilot: ChargeModel;
  contractUrl?: string;
  note?: string;
  /** What the company says happens if the robot stops; optional, any part may be left out. */
  ifItStops?: IfItStops;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
/** A real calendar date in 2020 to 2100, as UTC milliseconds, or null. */
export function isoDateMs(value: unknown): number | null {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  const year = Number(value.slice(0, 4));
  return year >= 2020 && year <= 2100 ? ms : null;
}

/** The length in whole weeks, rounded up: from the weeks given, or the days from start to end inclusive. */
export function finalTermsWeeks(terms: Pick<FinalTerms, "startDate" | "endDate" | "weeks">): number {
  if (typeof terms.weeks === "number") return terms.weeks;
  const start = isoDateMs(terms.startDate), end = isoDateMs(terms.endDate);
  return start === null || end === null ? 1 : Math.max(1, Math.ceil(((end - start) / DAY_MS + 1) / 7));
}

const cleanText = (value: unknown, max: number, required: boolean): string | null | undefined => {
  if (value === undefined || value === null || value === "") return required ? null : undefined;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return required ? null : undefined;
  return text.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? text : null;
};

/** An https link to the company's own document, or null. No credentials, no fragment tricks, at most 300 characters. */
export function acceptedContractUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > FINAL_TERMS_URL_MAX) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return null;
    // The stored link is the encoded one, which can be longer than what was typed, and is checked again on every read.
    const link = url.toString();
    return link.length <= FINAL_TERMS_URL_MAX ? link : null;
  } catch { return null; }
}

/** Well-formed final terms in one key order, or null. Never throws. */
export function sanitizeFinalTerms(value: unknown): FinalTerms | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, any>;
  const allowed = ["startDate", "endDate", "weeks", "robots", "work", "successRule", "siteProvides", "sitePays", "fleet", "afterPilot",
    "contractUrl", "note", "ifItStops"];
  if (Object.keys(raw).some(key => !allowed.includes(key))) return null;
  const start = isoDateMs(raw.startDate);
  if (start === null) return null;
  const hasEnd = raw.endDate !== undefined && raw.endDate !== null, hasWeeks = raw.weeks !== undefined && raw.weeks !== null;
  if (hasEnd === hasWeeks) return null;
  if (hasEnd) { const end = isoDateMs(raw.endDate); if (end === null || end < start) return null; }
  if (hasWeeks && (!Number.isInteger(raw.weeks) || raw.weeks < FINAL_TERMS_WEEKS_MIN || raw.weeks > FINAL_TERMS_WEEKS_MAX)) return null;
  const robots = raw.robots;
  if (!robots || typeof robots !== "object" || Object.keys(robots).some(key => key !== "count" && key !== "which")) return null;
  if (!Number.isInteger(robots.count) || robots.count < FINAL_TERMS_ROBOTS_MIN || robots.count > FINAL_TERMS_ROBOTS_MAX) return null;
  const which = cleanText(robots.which, FINAL_TERMS_ROBOT_NAME_MAX, true);
  const work = cleanText(raw.work, FINAL_TERMS_TEXT_MAX, true);
  const successRule = cleanText(raw.successRule, FINAL_TERMS_TEXT_MAX, true);
  const note = cleanText(raw.note, FINAL_TERMS_TEXT_MAX, false);
  if (!which || !work || !successRule || note === null) return null;
  if (!Array.isArray(raw.siteProvides) || new Set(raw.siteProvides).size !== raw.siteProvides.length
    || !raw.siteProvides.every((item: unknown) => (SITE_PROVIDES as readonly string[]).includes(String(item)))) return null;
  // An offer's "Determined after reviewing the job" is never what final terms record: the company says what the site pays.
  if (!isPilotSitePays(raw.sitePays) || raw.sitePays.kind === "after_review" || !(CHARGE_MODELS as readonly string[]).includes(raw.afterPilot)) return null;
  const pays = raw.sitePays as Record<string, any>;
  const setUp = pays.kind !== "nothing" && pays.setUp !== undefined ? { setUp: pays.setUp as number } : {};
  const sitePays: PilotSitePays = pays.kind === "nothing" ? { kind: "nothing" } : pays.kind === "by_robot" ? { kind: "by_robot", ...setUp }
    : { kind: pays.kind, low: pays.low, high: pays.high, ...setUp };
  const priced = sitePays.kind === "by_robot";
  const fleet = raw.fleet === undefined ? undefined : sanitizeFleet(raw.fleet, priced);
  if (fleet === null || (priced && !fleet)) return null;
  let contractUrl: string | undefined;
  if (raw.contractUrl !== undefined && raw.contractUrl !== null && raw.contractUrl !== "") {
    const accepted = acceptedContractUrl(raw.contractUrl);
    if (!accepted) return null;
    contractUrl = accepted;
  }
  // Unknown codes are dropped, never refused; an object with no known part is left out.
  const ifItStops = sanitizeIfItStops(raw.ifItStops);
  return { startDate: raw.startDate, ...(hasEnd ? { endDate: raw.endDate } : { weeks: raw.weeks }),
    robots: { count: robots.count, which }, work, successRule, siteProvides: raw.siteProvides as SiteProvides[], sitePays,
    ...(fleet ? { fleet } : {}), afterPilot: raw.afterPilot, ...(contractUrl ? { contractUrl } : {}), ...(note ? { note } : {}),
    ...(ifItStops ? { ifItStops } : {}) };
}

/* ---------------------------------------------------------------------------------------------- versions */

/**
 * One version of the terms on record. `open`: waiting on the site (with `changeAsk` once the site asked for a change).
 * `agreed`, `declined` (the site is not going ahead) and `withdrawn` (the company took it back) are closed.
 */
export const FINAL_TERMS_STATUSES = ["open", "agreed", "declined", "withdrawn"] as const;
export type FinalTermsStatus = (typeof FINAL_TERMS_STATUSES)[number];

export interface FinalTermsVersionView {
  n: number;
  terms: FinalTerms;
  sentAtIso: string;
  status: FinalTermsStatus;
  changeAsk?: { note: string; atIso: string };
  agreedAtIso?: string;
  declinedAtIso?: string;
}
/** What the site's entry for a company carries (`SiteCompanyEntry.finalTerms`): newest version last. */
export interface SiteFinalTerms {
  versions: FinalTermsVersionView[];
  /** Always the site's `.1`: the id a page loaded before `statementVersionNow` existed echoes under the `.1` words it shows. */
  statementVersion: string;
  /** The site statement the page shows and its press records: the one that pairs with the open version's company statement. */
  statementVersionNow?: string;
  /** Both sides agreed the terms under the `.2` statements: "Stopped" asks how it ended (`finalTermsShowsEnding`). */
  showsEnding?: boolean;
  /** Problems either side reported, oldest first; present (maybe empty) once terms are agreed (`deploymentRecord.ts`). */
  problems?: Problem[];
  /** The end questions as this side's page reads them, once terms are agreed; never the `again` answer (`deploymentRecord.ts`). */
  review?: ReviewView;
  /** Participant-only summaries on the current agreement. Each side opts in separately. */
  shiftSharing?: ShiftSharing;
  shifts?: ShiftRecord[];
}
/** What the company's job page carries. */
export interface CompanyFinalTerms {
  versions: FinalTermsVersionView[];
  /** The company's own published fleet, to pick robots from. */
  ownFleet: FleetRobot[];
  /** Always the company's `.1`: the id a page loaded before `statementVersionNow` existed echoes under the `.1` words it shows. */
  statementVersion: string;
  /** The company statement the page shows and its press records: the current one. */
  statementVersionNow?: string;
  /** Marks made by either side, newest last. */
  marks: DeploymentMark[];
  /** Both sides agreed the terms under the `.2` statements: "Stopped" asks how it ended (`finalTermsShowsEnding`). */
  showsEnding?: boolean;
  /** Problems either side reported, oldest first; present (maybe empty) once terms are agreed (`deploymentRecord.ts`). */
  problems?: Problem[];
  /** The end questions as this side's page reads them, once terms are agreed; never the `again` answer (`deploymentRecord.ts`). */
  review?: ReviewView;
  /** Participant-only summaries on the current agreement. Each side opts in separately. */
  shiftSharing?: ShiftSharing;
  shifts?: ShiftRecord[];
  /** The company's own "If a robot stops" statement (`standsBehind.ts`): where its form starts when no terms were sent yet. */
  ifItStopsDefault?: IfItStops;
}

/** The newest version that is not withdrawn, or null. */
export const latestFinalTerms = (versions: readonly FinalTermsVersionView[]): FinalTermsVersionView | null =>
  [...versions].reverse().find(version => version.status !== "withdrawn") ?? null;
export const openFinalTerms = (versions: readonly FinalTermsVersionView[] | undefined): FinalTermsVersionView | null =>
  [...(versions ?? [])].reverse().find(version => version.status === "open") ?? null;
export const agreedFinalTerms = (versions: readonly FinalTermsVersionView[] | undefined): FinalTermsVersionView | null =>
  [...(versions ?? [])].reverse().find(version => version.status === "agreed") ?? null;

/* --------------------------------------------------------------------------------------------- the marks */

/** Once running, either side marks one of these with a date; each is that side's outcome answer (`jobOutcomeStates.ts`). */
export const DEPLOYMENT_MARK_STATES = ["robot_on_site", "robot_working", "robot_stopped"] as const;
export type DeploymentMarkState = (typeof DEPLOYMENT_MARK_STATES)[number];
export const DEPLOYMENT_MARK_LABELS: Readonly<Record<DeploymentMarkState, string>> = {
  robot_on_site: "Robots on site", robot_working: "Doing the job", robot_stopped: "Stopped" };
export const isDeploymentMarkState = (value: unknown): value is DeploymentMarkState =>
  (DEPLOYMENT_MARK_STATES as readonly string[]).includes(String(value));
/** `ending` and `stoppedReason` only on a "Stopped" mark under `.2` terms (`deploymentRecord.ts`). */
export interface DeploymentMark { by: "site" | "company"; state: DeploymentMarkState; atIso: string; ending?: StoppedEnding;
  stoppedReason?: StoppedEarlyReason }
/** Whose mark it is, as the page says it. */
export const markWords = (mark: { by: "site" | "company"; state: OutcomeState | DeploymentMarkState }, company: string, reader: "site" | "company" | "public") =>
  `${DEPLOYMENT_MARK_LABELS[mark.state as DeploymentMarkState] ?? mark.state}, marked by ${mark.by === "site"
    ? (reader === "site" ? "you" : "the site") : (reader === "company" ? "you" : company)}`;

/* ------------------------------------------------------------------------------------------------ words */

export const FINAL_TERMS_HEADING = "Final terms";
export const SEND_FINAL_TERMS_LABEL = "Send final terms";
export const SEND_FINAL_TERMS_AGAIN_LABEL = "Send changed terms";
export const WITHDRAW_FINAL_TERMS_LABEL = "Withdraw these terms";
export const AGREE_FINAL_TERMS_LABEL = "Agree to these terms";
export const ASK_FOR_CHANGE_LABEL = "Ask for a change";
export const NOT_GOING_AHEAD_LABEL = "Not going ahead";
/** The same press on changed terms: it says no to the change only, and the version agreed keeps running. */
export const KEEP_CURRENT_TERMS_LABEL = "Keep the current terms";
export const FINAL_TERMS_KEPT_LINE = (atIso: string) => `The site kept the terms agreed before, ${finalTermsDate(atIso)}.`;
/** Whether a version declined was a change to terms already agreed by then. */
export function declinedAChange(versions: readonly Pick<FinalTermsVersionView, "status" | "agreedAtIso" | "declinedAtIso">[],
  version: Pick<FinalTermsVersionView, "status" | "declinedAtIso">): boolean {
  const { status, declinedAtIso } = version;
  return status === "declined" && declinedAtIso !== undefined
    && versions.some(other => other.status === "agreed" && other.agreedAtIso !== undefined && other.agreedAtIso <= declinedAtIso);
}
export const FINAL_TERMS_COMPANY_LEAD = "You and the site agreed to meet. Send your final terms here; the site answers on its job page.";
export const finalTermsFigureLabel = (company: string) => `${company}'s own figure. Paid directly to ${company}, not through Fullshift.`;
export const FINAL_TERMS_SENT_LINE = (atIso: string) => `Sent ${finalTermsDate(atIso)}. Waiting for the site.`;
export const FINAL_TERMS_AGREED_LINE = (atIso: string) => `Agreed ${finalTermsDate(atIso)}.`;
export const FINAL_TERMS_DECLINED_LINE = (atIso: string) => `The site said it is not going ahead, ${finalTermsDate(atIso)}.`;
export const FINAL_TERMS_WITHDRAWN_LINE = "You withdrew these terms.";
export const FINAL_TERMS_CHANGE_ASKED_LINE = (atIso: string) => `The site asked for a change on ${finalTermsDate(atIso)}.`;
export const FINAL_TERMS_FAILED = "That could not be saved just now. Try again shortly.";
export const FINAL_TERMS_INVALID = "Check the terms: dates, number of robots (1 to 50), the work and the success rule are needed, "
  + "an amount must be typed as a number, and a link must start with https and be at most 300 characters, "
  + "counting a space as 3 and an accented letter as 6.";
export const FINAL_TERMS_MARK_HEADING = "How the deployment is going";
export const DEPLOYMENTS_AGREED_HEADING = "Deployments agreed on Fullshift";
export const DEPLOYMENTS_RECORD_NOTE = "Fullshift's record of what both sides pressed. Fullshift has not checked how any deployment went.";
export const DEPLOYMENTS_NONE = "No deployment agreed on Fullshift yet.";
export const deploymentsAgreedCount = (count: number) => `${count} ${count === 1 ? "deployment" : "deployments"} agreed on Fullshift`;
export const siteAgreedCount = (count: number) => `This site has agreed ${count} ${count === 1 ? "deployment" : "deployments"} through Fullshift`;

/** The browser's own day, as a date field takes it. */
export function localDay(now: Date = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function finalTermsDate(atIso: string): string {
  return momentInWords(atIso, { year: "numeric", month: "short", day: "numeric" }) ?? atIso;
}
const plainDate = (value: string) => calendarDateInWords(value, { year: "numeric", month: "short", day: "numeric" });

export interface FinalTermsFact { key: string; label: string; value: string; more?: string[]; note?: string }
/** The terms as labelled values, in order, worded for who reads them. `company` is the company's name. */
export function finalTermsFacts(terms: FinalTerms, company: string, reader: "site" | "company"): FinalTermsFact[] {
  const figure = terms.sitePays.kind === "by_robot" ? PAYS_BY_ROBOT : sitePaysInWords(terms.sitePays);
  const more = sitePaysMoreLines(terms.sitePays);
  const robotRates = terms.sitePays.kind === "by_robot" ? (terms.fleet ?? []).flatMap(robot => {
    const rates = fleetRatesInWords(robot.rates);
    return rates ? [`${robot.name ?? "Robot"}: ${rates}`] : [];
  }) : [];
  const weeks = finalTermsWeeks(terms);
  return [
    { key: "when", label: "Dates", value: terms.endDate ? `${plainDate(terms.startDate)} to ${plainDate(terms.endDate)}`
      : `From ${plainDate(terms.startDate)}, ${terms.weeks} ${terms.weeks === 1 ? "week" : "weeks"}` },
    { key: "length", label: "Length", value: `${weeks} ${weeks === 1 ? "week" : "weeks"}` },
    { key: "robots", label: "Robots", value: `${terms.robots.count} × ${terms.robots.which}` },
    { key: "work", label: "The work", value: terms.work },
    { key: "success", label: "Success rule", value: terms.successRule },
    { key: "provides", label: reader === "site" ? "You provide" : "Site provides",
      value: terms.siteProvides.length ? terms.siteProvides.map(item => SITE_PROVIDES_LABELS[item]).join(", ") : "Nothing listed" },
    { key: "pays", label: reader === "site" ? "Cost to you" : "Site pays",
      value: terms.sitePays.kind === "nothing" ? (reader === "site" ? "Free" : "Nothing") : figure ?? "Not stated",
      ...(more.length || robotRates.length ? { more: [...robotRates, ...more] } : {}),
      ...(terms.sitePays.kind !== "nothing" ? { note: reader === "company" ? "Your own figure. Paid directly to you, not through Fullshift." : finalTermsFigureLabel(company) } : {}) },
    { key: "after", label: "After the first stage", value: CHARGE_MODEL_LABELS[terms.afterPilot] },
    ...(terms.ifItStops && ifItStopsText(terms.ifItStops) ? [{ key: "if-it-stops", label: IF_IT_STOPS_LABEL, value: ifItStopsText(terms.ifItStops) }] : []),
  ];
}
export { usdInWords };

/* ------------------------------------------------------------------------------------- deployment history */

/** A deployment's status on a company's page (spec 2026-12-09); the labels are `DEPLOYMENT_STATUS_LABELS` in `companyProfiles.ts`. */
export const DEPLOYMENT_STATUSES = ["agreed", "robots_on_site", "doing_the_job", "finished_as_agreed", "stopped_early", "stopped"] as const;
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];
export const isDeploymentStatus = (value: unknown): value is DeploymentStatus => (DEPLOYMENT_STATUSES as readonly unknown[]).includes(value);

/** One deployment agreed on Fullshift, as a company's public page lists it: never anything of the site. */
export interface DeploymentHistoryItem {
  kind: OfferJobType | null;
  weeks: number;
  robots: number;
  /** YYYY-MM. */
  agreedMonth: string;
  latestMark?: DeploymentMark;
  /** From both sides' marks (spec 2026-12-09, "A company's record"). */
  status: DeploymentStatus;
  /** What each side recorded under a stopped deployment (`recordedLine`), site first; empty unless both sides pressed under `.2`. */
  recorded: string[];
}
export interface DeploymentHistory { count: number; items: DeploymentHistoryItem[] }
/** One recorded line per side. */
const RECORDED_LINES_MAX = 2;

/** "June 2026" from "2026-06". */
export function agreedMonthInWords(month: string): string {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? month : date.toLocaleDateString("en-US", { year: "numeric", month: "long", timeZone: "UTC" });
}

export function sanitizeDeploymentHistory(value: unknown): DeploymentHistory | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, any>;
  if (!Number.isInteger(raw.count) || raw.count < 0 || !Array.isArray(raw.items)) return null;
  const items = raw.items.flatMap((item: any): DeploymentHistoryItem[] => {
    if (!item || typeof item !== "object" || !Number.isInteger(item.weeks) || !Number.isInteger(item.robots)
      || typeof item.agreedMonth !== "string" || !/^\d{4}-\d{2}$/.test(item.agreedMonth)) return [];
    const mark = item.latestMark;
    const latestMark = mark && (mark.by === "site" || mark.by === "company") && isDeploymentMarkState(mark.state) && typeof mark.atIso === "string"
      ? { by: mark.by, state: mark.state, atIso: mark.atIso } as DeploymentMark : null;
    // A payload from before the status was sent reads it from its latest mark, as that mark alone says it.
    const status: DeploymentStatus = isDeploymentStatus(item.status) ? item.status : !latestMark ? "agreed"
      : latestMark.state === "robot_on_site" ? "robots_on_site" : latestMark.state === "robot_working" ? "doing_the_job" : "stopped";
    // At most one line per side (site first), each no longer than a short line of the terms.
    const recorded = Array.isArray(item.recorded) ? item.recorded.filter((line: unknown): line is string => typeof line === "string")
      .slice(0, RECORDED_LINES_MAX).map((line: string) => line.slice(0, FINAL_TERMS_ROBOT_NAME_MAX)) : [];
    return [{ kind: typeof item.kind === "string" ? item.kind as OfferJobType : null, weeks: item.weeks, robots: item.robots,
      agreedMonth: item.agreedMonth, ...(latestMark ? { latestMark } : {}), status, recorded }];
  });
  return { count: raw.count, items };
}

/** What a site's card says of a company: how many, and where its public page is when it has one. */
export interface DeploymentsAgreed { count: number; companyPath: string | null }

/** A cheap shape check for a card's count: at least one, and a public page path only of the form Fullshift makes. */
export function sanitizeDeploymentsAgreed(value: unknown): DeploymentsAgreed | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.count !== "number" || !Number.isInteger(raw.count) || raw.count < 1) return null;
  return { count: raw.count, companyPath: typeof raw.companyPath === "string" && /^\/companies\/c-[a-f0-9]{20}$/.test(raw.companyPath) ? raw.companyPath : null };
}
