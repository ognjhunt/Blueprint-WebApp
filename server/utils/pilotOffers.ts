/**
 * Pilot offers (owner, 2026-11-28): the one path that saves a company's standing offer, shows a site the offers that fit
 * its job on paper, records the site's request, and turns the company's confirmation into an introduction.
 *
 * Up to three offers per company, one per kind of job (owner, 2026-11-30; `companyOffers.ts`): offer 1 is the record's top
 * level, as a single offer always was; offers 2 and 3 are in `moreOffers`, with `morePublished`. For one job a site sees the
 * one offer of a company that fits (`offerChosenForJob`), and everything below works for that offer.
 *
 * Records (Admin SDK only; the client never reads them, so the rules' catch-all denial covers them):
 * - `pilotOffers/{companyId}`: `{ schemaVersion: 1, companyId, published, revision, kinds, limits, terms, statementVersion,
 *   acceptedByUid, updatedAtIso, publishedAtIso?, markFetch?, robots?, robotKinds?, pastWork?, pastWorkChecked?, publicSlug? }`;
 *   `robotKinds` is the robots offer 1 uses (owner, 2026-12-01; each entry of `moreOffers` may hold its own). The
 *   company's name and website are read from `robotTeamAccess` when an offer is shown, never copied here; `markFetch`
 *   holds only the website host its icon is owed for (`companyMark.ts`); `pastWorkChecked` the digests of the past-work
 *   lines the model name check cleared (`pastWorkNameCheck`), the only lines ever shown. Past-work entries may carry
 *   `months` and `running` (owner, 2026-12-16; edited on `/settings/past-deployments`, `pastDeployments.ts`).
 * - `inboundRequests/{id}/pilotRequests/{companyId}`: `{ schemaVersion: 1, offerRevision, offerSnapshot, requestedAtIso,
 *   introductionStatementVersion, state, refusal?, decidedAtIso?, introducedAtIso? }`. `state` is stored as
 *   `requested`, `confirmed` or `refused`; `question` and `declined` are read from the company's own answer given after
 *   the request through the ordinary answer path, which is unchanged.
 *   A company may send its offer first (`sendPilotOffer`): the doc then carries `origin: "company"`, `offeredAtIso` and
 *   `state: "offered"`, and gains `requestedAtIso` and `introductionStatementVersion` when the site accepts it.
 *
 * What crosses, by construction: a site sees an offer's company name and website (as an applicant row shows them, with
 * the same filter for contact details), the offer's own terms and an opaque `offerRef`; never the company's id or its
 * contact details. A company sees the site's request and its own terms as of the request; never the site's name, place
 * or contact details. Those cross only through `requestIntroduction`, the one place they ever do.
 *
 * Confirm is two steps (spec addendum A2): (1) an ordinary Apply through `recordCompanyAnswer`, under the company's
 * response line, which assigns the company's alias; (2) `requestIntroduction` for the site's earlier press, under the
 * introduction sentence the site was shown and recorded with it. If (2) refuses, the Apply stands as an ordinary
 * application the site can accept, and the request records why.
 *
 * Nothing here holds a job or adds a gate: a withdrawn or unlisted job, and a company that is not approved or whose Terms
 * are not current, are refused exactly as the answer and Accept paths refuse them.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { CHARGE_MODELS, COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS, COMPANY_START_WINDOWS, INTRODUCIBLE_RESPONSE_STATES }
  from "../../client/src/lib/companyResponses";
import {
  ITEMS_PER_HOUR_MAX, PILOT_HOURS_LIMITS, PILOT_MAX_KG_MAX, PILOT_MAX_KG_MIN, PILOT_MAX_KG_REFUSED, PILOT_OFFER_JOB_TYPES, PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE,
  autoIntroduceResponseVersion, pilotOfferStatementLists,
  PILOT_RATE_LIMITS, PILOT_REQUEST_EMAIL_BODY, PILOT_REQUEST_EMAIL_LINE, PILOT_SIZE_LIMITS, PILOT_WEEKS_MAX,
  PILOT_WEEKS_MIN, PUBLIC_COMPANY_SLUG, SITE_PROVIDES, US_STATE_CODES, acceptedBookingUrl, autoIntroduceIsOffered, isPilotSitePays, pilotRequestAboutLine,
  pilotRequestEmailSubject, sanitizePilotOfferBody, OFFER_STATES_NOT_STATED, sanitizeFleet, PILOT_PAY_KINDS, FLEET_MAX, FLEET_MIN_DAYS_MAX, FLEET_RATE_KEYS, FLEET_RUNS, FLEET_TEXT_MAX, type CompanyPilotRequest, type OfferJobType, type PilotOfferBody, type PilotOfferLine, type PilotOfferTerms, type PilotOfferView, type PilotRequestRefusal, type PilotRequestState,
  type PilotSendRefusal, type PilotSheet, type SitePilotOffer, type SitePilotOffers,
} from "../../client/src/lib/pilotOffers";
import { pilotJobTypeOf, pilotOfferFit, type PilotFitJob } from "../../client/src/lib/pilotOfferFit";
import { hoursPerWeekOf } from "./jobPreferences";
import { jobNumberBands, jobNumbersOf } from "./jobNumbers";
import { introductionPressInForce } from "../../client/src/lib/siteIntroductions";
import { anyOfferFits, anyOfferPublished, listingOffersOf, MAX_COMPANY_OFFERS, offerChosenForJob, offerListsRobots, publishedOfferRecords,
  publishedOffersForFit, publishedOffersOf, storedOffersOf, type OfferForFit, type OfferIndex } from "./companyOffers";
import { robotPreferenceOf } from "../../client/src/lib/robotPreference";
import { jobCardTagOf, noSiteAnswerYet, type JobCardTag } from "../../client/src/lib/companyJobActivity";
import type { CompanyJobStanding } from "../../client/src/lib/companyHome";
import { applicantNameHoldsContactDetails, applicantWebsiteOrigin } from "../../client/src/lib/companyApplicant";
import type { SiteCompanyActivity } from "../../client/src/lib/companyResponses";
import {
  PAST_WORK_LINE_MAX_CHARS, PAST_WORK_MAX, PAST_WORK_MONTHS_MAX, PAST_WORK_REFUSED, PAST_WORK_TOO_MANY, PAST_WORK_URL_MAX_CHARS, PAST_WORK_YEAR_REFUSED,
  COMPANY_SLUG, ROBOT_KINDS, ROBOT_MODEL_MAX_CHARS, ROBOT_MODELS_MAX, ROBOTS_REFUSED, acceptedOwnSiteUrl, pastWorkYearOk,
  offerRobotKinds, profileTextProblem, robotKindsOf, sanitizeOfferRobots, sanitizePastWork, type ProfileRefusal,
} from "../../client/src/lib/companyProfiles";
import { companyMaySeeJobs } from "./companyTerms";
import { hasInternalTestCompanyMarker, isInternalTestCompanyRow } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { posterProvenByAccount } from "./describedJob";
import { accessRecordId, ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { readJobFacts } from "./jobFacts";
import { siteSeenAtOf } from "./siteSawApplication";
import { companyAnswerSpeed, type AnswerSpeed } from "./companyAnswerSpeed";
import type { OfferDecisionSource } from "./companyDecisionHistory";
import { companyStatementsOf } from "./companyStatements";
import { companyIdentityOf, resetPublicCompaniesCache } from "./companyProfileCache";
import { sharedRead } from "./sharedRead";
import { jobReadingOf } from "./siteRobotFit";
import { profileTextForNameCheck } from "../../client/src/lib/companyProfiles";
import { companyProfileLineKey, screenCompanyProfileLine } from "./freeTextScreening";
import { introductionAttemptOf, introductionCompanyKey, RETRYABLE_CANCEL_REASONS } from "./jobIntroductionGate";
import { emailAddressBlocked } from "./email-suppression";
import { PILOT_REQUEST_ENDED_SITE_KIND, pilotRequestEndedNoticeIsCurrent, pilotRequestWaitIsCurrent, PILOT_REQUEST_REMINDER_KIND,
  recordPilotRequestWait } from "./pilotRequestWaits";

export const PILOT_OFFERS_COLLECTION = "pilotOffers";
export const PILOT_REQUESTS_COLLECTION = "pilotRequests";
export const PILOT_REQUEST_EMAIL_KIND = "pilot_requested_company" as const;
export const pilotRequestEmailKey = (jobId: string, companyId: string) => `${PILOT_REQUEST_EMAIL_KIND}:${jobId}:${companyId}`;

const JOBS = "inboundRequests";
const COMPANY_ID = /^[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Far above any real count of published offers; a single-field query, no extra index. */
const OFFER_READ_LIMIT = 2000;
/** How long the site's pages keep one read of the published offers: an offer saved in another process shows within it. */
export const PUBLISHED_OFFERS_KEPT_MS = 60_000;
type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;

function requireDb() {
  if (!db) throw new Error("pilot_offer_store_unavailable");
  return db;
}

/**
 * The published offers as a site's job page reads them (`pilotOffersForSite`): one read shared by every page for a minute
 * (`sharedRead.ts`; efficiency audit 2026-12-02, E2), so a page view does not read every company's offer. A save here is
 * read again at once (`forgetPublishedOffers`). Only what a page shows: the site's press reads the offer, the company and
 * the request itself, in its own transaction (`requestPilot`), and every email reads them when it goes.
 */
const publishedOffersShown = sharedRead(() => publishedOfferRecords(requireDb(), OFFER_READ_LIMIT), PUBLISHED_OFFERS_KEPT_MS);
/** An offer was saved, or its icon stored, here: the next page reads the published offers again. */
export function forgetPublishedOffers(): void {
  publishedOffersShown.forget();
}

/* ------------------------------------------------------------------ the company's offer */

const unique = <T>(list: T[]) => new Set(list).size === list.length;

/** A robot's name or maker as typed: one line, its spaces made single, then one to `FLEET_TEXT_MAX` characters. */
const fleetWords = z.string().transform(value => value.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(FLEET_TEXT_MAX)
  .refine(value => !/[<>]/.test(value)));

/** The offer as the company's form sends it (`PUT /api/site-worlds/pilot-offer`). Strict: unknown fields are refused. */
export const pilotOfferInputSchema = z.object({
  published: z.boolean(),
  kinds: z.array(z.enum(PILOT_OFFER_JOB_TYPES)).min(1).max(PILOT_OFFER_JOB_TYPES.length).refine(unique),
  limits: z.object({
    maxKg: z.number().min(PILOT_MAX_KG_MIN).max(PILOT_MAX_KG_MAX).nullable(),
    maxSide: z.enum(PILOT_SIZE_LIMITS).nullable(),
    minHours: z.enum(PILOT_HOURS_LIMITS).nullable(),
    // The smallest job by rate (owner-approved, 2026-11-30): optional, absent or null for none.
    minRate: z.enum(PILOT_RATE_LIMITS).nullable().optional(),
    // "not_stated": the company has not said where it works (first-yes design, 2026-12-14).
    states: z.union([z.literal("all_us"), z.literal(OFFER_STATES_NOT_STATED), z.array(z.string().refine(code => US_STATE_CODES.includes(code))).min(1)
      .max(US_STATE_CODES.length).refine(unique)]),
  }).strict(),
  terms: z.object({
    // Weeks and the earliest start may be left out: not stated (first-yes design, 2026-12-14).
    weeks: z.number().int().min(PILOT_WEEKS_MIN).max(PILOT_WEEKS_MAX).optional(),
    sitePays: z.union([z.object({ kind: z.literal("nothing") }).strict(),
      // Not stated: "Determined after reviewing the job", never Free (first-yes design, 2026-12-14).
      z.object({ kind: z.literal("after_review") }).strict(),
      // Per item, the robots' own rates (`by_robot`) and a one-time set-up amount (an option for the owner, 2026-12-06;
      // `isPilotSitePays` bounds each).
      z.object({ kind: z.enum(PILOT_PAY_KINDS), low: z.number(), high: z.number(), setUp: z.number().optional() }).strict(),
      z.object({ kind: z.literal("by_robot"), setUp: z.number().optional() }).strict()]).refine(isPilotSitePays),
    siteProvides: z.array(z.enum(SITE_PROVIDES)).max(SITE_PROVIDES.length).refine(unique),
    earliestStart: z.enum(COMPANY_START_WINDOWS).optional(),
    afterPilot: z.enum(CHARGE_MODELS),
    // "You pay only once it runs at the agreed rate" (owner-approved, 2026-11-30): optional.
    paysOnceAtRate: z.boolean().optional(),
    // The robots this offer uses, each with its name, maker, kind, own rates, minimum booking and how it works (an option
    // for the owner, 2026-12-06: "just copy the ui/ux of how robowork does it"). Part of the terms; every word screened at
    // save (`profileTextProblem`, as a model name is); well formed as the body reads it (`sanitizeFleet`, checked with the whole body).
    fleet: z.array(z.object({
      name: fleetWords.optional(),
      maker: fleetWords.optional(),
      kind: z.enum(ROBOT_KINDS),
      rates: z.object(Object.fromEntries(FLEET_RATE_KEYS.map(key => [key, z.number().optional()]))).strict().optional(),
      minDays: z.number().int().min(1).max(FLEET_MIN_DAYS_MAX).optional(),
      runs: z.array(z.enum(FLEET_RUNS)).min(1).max(FLEET_RUNS.length).refine(unique).optional(),
    }).strict()).min(1).max(FLEET_MAX).optional(),
    // How many items an hour the robot does, the company's own figure (owner, 2026-12-16): optional, a whole number.
    itemsPerHour: z.number().int().min(1).max(ITEMS_PER_HOUR_MAX).optional(),
  }).strict().refine(terms => terms.fleet === undefined || sanitizeFleet(terms.fleet, terms.sitePays.kind === "by_robot") !== null,
    { path: ["fleet"] })
    .refine(terms => terms.sitePays.kind !== "by_robot" || terms.fleet !== undefined, { path: ["fleet"] }),
  // The statement the company read under the form: one in force (`PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE`): the current
  // one (`.4`, the shorter one, which lists the company publicly as `.3` does), `.3` (the same listing, in "meet" words) or
  // `.2` (the same listing) from a form loaded before it, or `.1` from one loaded before that, which shows nothing more
  // than `.1` says and carries no robots or past work. Recorded as pressed.
  statementVersion: z.enum(PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE),
  // Spec 10: the robots the company uses and its own past work, only under a statement that lists them (`.2` to `.4`). Each
  // word is screened at save (`savePilotOffer`). Absent: left as they were.
  robots: z.object({
    kinds: z.array(z.enum(ROBOT_KINDS)).max(ROBOT_KINDS.length).refine(unique),
    models: z.array(z.string().trim().min(1).max(ROBOT_MODEL_MAX_CHARS)).max(ROBOT_MODELS_MAX).refine(unique),
  }).strict().optional(),
  // The robots this one offer uses (owner, 2026-12-01: each offer may use different robots), from the same closed list as
  // the company's robots, each once; only under a statement that lists them. Absent: left as they were.
  robotKinds: z.array(z.enum(ROBOT_KINDS)).max(ROBOT_KINDS.length).refine(unique).optional(),
  pastWork: z.array(z.object({
    kind: z.enum(PILOT_OFFER_JOB_TYPES),
    robot: z.enum(ROBOT_KINDS),
    year: z.number().int().refine(year => pastWorkYearOk(year)),
    line: z.string().trim().min(1).max(PAST_WORK_LINE_MAX_CHARS),
    url: z.string().max(PAST_WORK_URL_MAX_CHARS).nullable().optional(),
    // How long it ran and whether it still runs (owner, 2026-12-16), kept only when set. Edited on the company's own page
    // (`pastDeployments.ts`); the offer form no longer sends past work.
    months: z.number().int().min(1).max(PAST_WORK_MONTHS_MAX).nullable().optional(),
    running: z.boolean().optional(),
  }).strict()).max(PAST_WORK_MAX).optional(),
  // "Agree to meet as soon as a site asks" (owner, 2026-11-28; "Introduce me as soon as a site asks" until 2026-12-01):
  // the company's Apply given in advance, under its response line, which the form shows while the switch is on. The
  // version names the label it read and that line, which must be one an answer may still be given under
  // (`AUTO_INTRODUCE_STATEMENTS`, `COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS`); a form loaded before 2026-12-01 sends the
  // first label's, or the "meet" label's over the 2026-11-25 line. Absent: the switch is left as it was (a form from
  // before the switch).
  autoIntroduce: z.boolean().optional(),
  autoIntroduceStatementVersion: z.string().refine(version => autoIntroduceResponseVersion(version, COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS) !== null)
    .optional(),
  // The company's booking link (Part E): checked against its own website when saved (`acceptedBookingUrl`). Null or
  // empty removes it; absent leaves it as it was.
  bookingUrl: z.string().max(2000).nullable().optional(),
  // Which of the company's up to three offers this is (owner, 2026-11-30; `companyOffers.ts`). Absent: offer 1.
  offerIndex: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
}).strict().refine(offer => offer.autoIntroduce !== true || offer.autoIntroduceStatementVersion !== undefined,
  { path: ["autoIntroduceStatementVersion"], message: "The response line's version is required." })
  // Robots and past work are shown only under a statement that says so: a form under `.1` may not send them.
  .refine(offer => pilotOfferStatementLists(offer.statementVersion)
    || (offer.robots === undefined && offer.robotKinds === undefined && offer.pastWork === undefined),
    { path: ["statementVersion"], message: "Robots and past work are published under the current statement." });
export type PilotOfferInput = z.infer<typeof pilotOfferInputSchema>;

/** Why a robot of the offer was refused at save. */
export const FLEET_REFUSED = `Check your robots: up to ${FLEET_MAX}, each named in up to ${FLEET_TEXT_MAX} characters, its rates in US `
  + "dollars with at most two decimals, a minimum booking in whole days from 1 to " + FLEET_MIN_DAYS_MAX + ", and rates only when "
  + "you charge by your robots' rates.";

/** Why the robot's pace was refused at save. */
export const ITEMS_PER_HOUR_REFUSED = `Enter how many items an hour your robot does as a whole number, from 1 to ${ITEMS_PER_HOUR_MAX
  .toLocaleString("en-US")}, or leave it empty.`;

/** A fourth offer, or a later offer before the one before it (owner, 2026-11-30: up to three, in order). */
export const OFFER_INDEX_REFUSED = "You can publish up to three deployment offers, one after another. Reload the page and try again.";

/** Why an offer was refused, naming the part that failed. */
export function pilotOfferRefusal(issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }>): string {
  const [field, detail] = issues[0]?.path ?? [];
  if (!issues[0] || issues[0].code === "unrecognized_keys") return "Your deployment offer could not be read. Reload the page and send it again.";
  if (field === "statementVersion" || field === "autoIntroduceStatementVersion")
    return "The wording on this page has changed. Reload the page, read it, then save again.";
  if (field === "kinds") return "Choose at least one kind of job you take.";
  if (field === "offerIndex") return OFFER_INDEX_REFUSED;
  if (field === "robots" || field === "robotKinds") return ROBOTS_REFUSED;
  if (field === "pastWork") {
    if (detail === undefined || issues[0].code === "too_big" && issues[0].path.length === 1) return PAST_WORK_TOO_MANY;
    return issues[0].path[2] === "year" ? PAST_WORK_YEAR_REFUSED : PAST_WORK_REFUSED;
  }
  if (field === "limits") {
    if (detail === "maxKg") return PILOT_MAX_KG_REFUSED;
    if (detail === "states") return "Choose where you work: every US state, or at least one state.";
    return "Choose each limit from its list.";
  }
  if (field === "terms") {
    if (detail === "weeks") return `Enter the first stage's length in whole weeks, from ${PILOT_WEEKS_MIN} to ${PILOT_WEEKS_MAX}.`;
    if (detail === "sitePays") return "Enter what the site pays in US dollars, with at most two decimals and the lower amount first, or choose Nothing.";
    if (detail === "fleet") return FLEET_REFUSED;
    if (detail === "itemsPerHour") return ITEMS_PER_HOUR_REFUSED;
    return "Choose each term from its list.";
  }
  return "Your deployment offer could not be read. Reload the page and send it again.";
}

/** A digest of what the offer says, so a request records which terms the site saw. */
export function pilotOfferRevision(body: PilotOfferBody): string {
  return createHash("sha256").update(JSON.stringify({ kinds: body.kinds, limits: body.limits, terms: body.terms })).digest("hex");
}
/** The revision of the terms a request holds (its `offerSnapshot`), as the site's page shows them; null for none. */
const snapshotRevisionOf = (request: Data | undefined): string | null => {
  const snapshot = sanitizePilotOfferBody(request?.offerSnapshot);
  return snapshot ? pilotOfferRevision(snapshot) : null;
};

/**
 * The stored offer as its company's form reads it, or null: offer 1 by default, else offer `index` (owner, 2026-11-30;
 * `companyOffers.ts`). The company's own fields (booking link, robots, past work, its page) are read from the record once.
 */
export function pilotOfferViewOf(record: Data | undefined, index: OfferIndex = 1): PilotOfferView | null {
  const chosen = storedOffersOf(record).find(offer => offer.index === index);
  if (!record || !chosen) return null;
  const stored = record;
  const own = chosen.data;
  const body = chosen.body;
  return { ...body, offerIndex: index, published: own.published === true, revision: String(own.revision ?? ""),
    statementVersion: String(own.statementVersion ?? ""), updatedAtIso: String(own.updatedAtIso ?? ""),
    autoIntroduce: own.autoIntroduce === true, bookingUrl: typeof stored.bookingUrl === "string" ? stored.bookingUrl : null,
    // While on: whether the agreement on record acts for this offer as it stands (paused or not), so the form asks to keep
    // agreeing when it does not (owner, 2026-12-02).
    ...(own.autoIntroduce === true ? { autoIntroduceActs: autoIntroduceAgreement({ ...own, published: true }, body) !== null } : {}),
    // Spec 10: only under a statement that lists them; the company's own form reads them back, with its page's address.
    ...(pilotOfferStatementLists(stored.statementVersion) ? { robots: sanitizeOfferRobots(stored.robots), pastWork: sanitizePastWork(stored.pastWork) } : {}),
    // The page is the company's: any of its offers may be the one that lists it (`listingOffersOf`).
    ...(typeof stored.publicSlug === "string" && (pilotOfferStatementLists(stored.statementVersion) || listingOffersOf(stored).length)
      ? { publicSlug: stored.publicSlug } : {}),
    // The robots this offer uses (owner, 2026-12-01), under a statement that lists them: its own, else the company's as saved.
    ...(offerListsRobots(stored, own) ? { robotKinds: offerRobotKinds(own, stored.robots) } : {}),
    // How the robot does the job (an option for the owner, 2026-12-06), when the company said.
  };
}

const AUTO_INTRODUCE_FIELDS = ["autoIntroduceStatementVersion", "autoIntroduceAtIso", "autoIntroduceByUid", "autoIntroduceRevision"] as const;

/**
 * The company's agreement, given in advance on its offer, to be introduced as soon as a site asks: who pressed and under
 * which response line, or null. Only while the switch is on, under a response line an answer may still be given under,
 * for the offer as it was when the switch was saved (`autoIntroduceRevision`): an offer changed since waits for the
 * company's Confirm.
 */
export function autoIntroduceAgreement(stored: Data | undefined, offer: PilotOfferBody | null):
  { uid: string; statementVersion: string } | null {
  // Held until the offer statement says it (`autoIntroduceIsOffered`): a choice on record is not acted on.
  if (!autoIntroduceIsOffered()) return null;
  if (!stored || !offer || stored.autoIntroduce !== true || stored.published !== true) return null;
  // Under any version of the switch (`AUTO_INTRODUCE_STATEMENTS`), while an answer may still be given under the response
  // line it names; the Apply is recorded under that line, the one the company read under the switch.
  const responseVersion = autoIntroduceResponseVersion(stored.autoIntroduceStatementVersion, COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS);
  if (!responseVersion) return null;
  if (typeof stored.autoIntroduceByUid !== "string" || !stored.autoIntroduceByUid.trim()) return null;
  if (stored.autoIntroduceRevision !== pilotOfferRevision(offer)) return null;
  return { uid: stored.autoIntroduceByUid, statementVersion: responseVersion };
}

/** Only an approved deployment company under the current Terms has an offer, and never Fullshift's internal test company. */
export function companyMayOffer(companyId: string, company: Data | undefined): boolean {
  return Boolean(company) && companyMaySeeJobs(company as never) && !hasInternalTestCompanyMarker(company)
    && !isInternalTestCompanyRow(companyId, company);
}

/**
 * A company's published offers, from its stored offer record, each with the robots it is matched on (`offerRobotsForFit`):
 * none unless it may offer (`companyMayOffer`). Read where a job is matched to the company's own offers (its new-job
 * emails, `jobAutoSend.ts`; its Find jobs marks and home, `companyListMarks`).
 */
export function companyPublishedOffers(stored: Data | undefined, companyId: string, company: Data | undefined): OfferForFit[] {
  if (!companyMayOffer(companyId, company)) return [];
  return publishedOffersForFit(stored);
}

export async function readPilotOffer(companyId: string, index: OfferIndex = 1): Promise<PilotOfferView | null> {
  const store = requireDb();
  return pilotOfferViewOf((await store.collection(PILOT_OFFERS_COLLECTION).doc(companyId).get()).data(), index);
}

/**
 * Each of the company's offers in one line, for its form's list and its home (`PilotOfferLine`): its number, whether it is
 * published, its kinds, the robots it uses (under a statement that lists them) and when it was saved and first published.
 */
export function pilotOfferLinesOf(record: Data | undefined): PilotOfferLine[] {
  const iso = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : undefined;
  const listing = new Set(listingOffersOf(record).map(offer => offer.index));
  return storedOffersOf(record).map(offer => {
    const updatedAtIso = iso(offer.data.updatedAtIso), publishedAtIso = iso(offer.data.publishedAtIso);
    return { index: offer.index, published: offer.data.published === true, kinds: offer.body.kinds,
      ...(listing.has(offer.index) ? { lists: true as const } : {}),
      ...(offerListsRobots(record!, offer.data) ? { robotKinds: offerRobotKinds(offer.data, record!.robots) } : {}),
      ...(updatedAtIso ? { updatedAtIso } : {}), ...(publishedAtIso ? { publishedAtIso } : {}) };
  });
}
export async function readPilotOfferList(companyId: string): Promise<PilotOfferLine[]> {
  const store = requireDb();
  return pilotOfferLinesOf((await store.collection(PILOT_OFFERS_COLLECTION).doc(companyId).get()).data());
}

/** `pastWorkUnchecked`: a past-work line the model name check could not read now is saved and shown to nobody (E-3). */
export type SavePilotOfferResult = { ok: true; offer: PilotOfferView; pastWorkUnchecked?: true }
  | { ok: false; reason: "company_not_approved" | "booking_url_refused" | "offer_index" | ProfileRefusal };

/** Save the company's offer: re-checks the company in the same transaction as the write. */
export async function savePilotOffer(input: { companyId: string; uid: string; offer: PilotOfferInput },
  now: () => Date = () => new Date()): Promise<SavePilotOfferResult> {
  const store = requireDb();
  const ref = store.collection(PILOT_OFFERS_COLLECTION).doc(input.companyId);
  const [{ markSiteOfferNoticesDue }, { markFetchForSave, MARK_FETCH_FIELD }] = await Promise.all([import("./siteOfferNotice"),
    import("./companyMark")]);
  // E-3: the model name check over each past-work line this save stores, before the transaction (a model call never
  // runs inside one). A name it finds refuses the save as the rule-based screening's would.
  const nameCheck = await pastWorkNameCheck(input);
  if (nameCheck.refusal) return { ok: false, reason: nameCheck.refusal };
  return store.runTransaction(async (tx): Promise<SavePilotOfferResult> => {
    const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId))).data();
    const prior = (await tx.get(ref)).data();
    if (!companyMayOffer(input.companyId, company)) return { ok: false, reason: "company_not_approved" };
    const body = sanitizePilotOfferBody(input.offer);
    if (!body) throw new Error("pilot_offer_invalid");
    // Offers 2 and 3 (owner, 2026-11-30): each after the one before it, beside offer 1, which they never change.
    const index: OfferIndex = input.offer.offerIndex ?? 1;
    const held = storedOffersOf(prior);
    const priorMore: Data[] = Array.isArray(prior?.moreOffers) ? prior!.moreOffers.slice(0, MAX_COMPANY_OFFERS - 1) : [];
    if (index > 1 && (!held.some(offer => offer.index === 1) || index - 2 > priorMore.length)) return { ok: false, reason: "offer_index" };
    // The fields this offer's own record holds: offer 1's are the record's top level, as a single offer's always were.
    const own: Data | undefined = index === 1 ? prior : priorMore[index - 2];
    // The booking link, checked against the company's own website as its record holds it now.
    const typedLink = input.offer.bookingUrl;
    const bookingUrl = typedLink === undefined ? (typeof prior?.bookingUrl === "string" ? prior.bookingUrl : null)
      : typedLink === null || !typedLink.trim() ? null : acceptedBookingUrl(typedLink, company?.website);
    if (typedLink && typedLink.trim() && !bookingUrl) return { ok: false, reason: "booking_url_refused" };
    // Spec 10: the robots and past work, screened against the company's record as it is now (`companyProfiles.ts`).
    const profile = profileFieldsForSave(input.offer, prior, company, nameCheck.cleared);
    if (!profile.ok) return { ok: false, reason: profile.reason };
    // Each robot's name and maker, screened as a model name is (`profileTextProblem`, no names rule: a maker is a name).
    const identity = companyIdentityOf(company);
    if ((body.terms.fleet ?? []).some(robot => [robot.name, robot.maker].some(text => text !== undefined
      && profileTextProblem(text, identity, { names: false }) !== null))) return { ok: false, reason: "profile_contact" };
    const atIso = now().toISOString();
    const revision = pilotOfferRevision(body);
    // The company's website icon, owed when a published offer has no copy for the website's host (`companyMark.ts`).
    // Read before any write; it never fails the save.
    // Whether offer 2 or 3 is published once this save is written (a new offer included), for the published-offer query.
    const nextMore: Data[] = [...priorMore];
    if (index > 1) nextMore[index - 2] = { published: input.offer.published };
    const morePublished = nextMore.some(entry => entry?.published === true);
    const offer1Published = index === 1 ? input.offer.published : prior?.published === true;
    const markFetch = await markFetchForSave(tx, { companyId: input.companyId, company, prior, published: offer1Published || morePublished,
      statementVersion: index === 1 ? input.offer.statementVersion : prior?.statementVersion, atIso });
    // The switch: on records who agreed, under which line, when, and for which offer; off clears nothing but the flag.
    const priorAuto = Object.fromEntries(AUTO_INTRODUCE_FIELDS.filter(field => typeof own?.[field] === "string")
      .map(field => [field, own![field] as string]));
    const auto = input.offer.autoIntroduce === true && autoIntroduceIsOffered() ? { autoIntroduce: true, autoIntroduceStatementVersion: input.offer.autoIntroduceStatementVersion,
      autoIntroduceAtIso: atIso, autoIntroduceByUid: input.uid, autoIntroduceRevision: revision }
      : { ...priorAuto, autoIntroduce: input.offer.autoIntroduce === false ? false : own?.autoIntroduce === true };
    if (index > 1) {
      // Offer 2 or 3: its own fields in `moreOffers`; the record's top level (offer 1 and the company's own fields) as it was,
      // but for the booking link, robots and past work when the form sent them.
      const extra = { published: input.offer.published, revision, ...body, statementVersion: input.offer.statementVersion,
        acceptedByUid: input.uid, updatedAtIso: atIso, ...auto, ...offerRobotFieldsForSave(input.offer, own),
        ...(input.offer.published ? { publishedAtIso: typeof own?.publishedAtIso === "string" ? own.publishedAtIso : atIso }
          : typeof own?.publishedAtIso === "string" ? { publishedAtIso: own.publishedAtIso } : {}) };
      const moreOffers = [...priorMore];
      moreOffers[index - 2] = extra;
      const record = { ...prior, bookingUrl, ...profile.fields, moreOffers, morePublished,
        ...(markFetch ? { [MARK_FETCH_FIELD]: markFetch } : {}) };
      tx.set(ref, record);
      if (input.offer.published) markSiteOfferNoticesDue(tx, atIso);
      return { ok: true, offer: pilotOfferViewOf(record, index)!, ...(profile.unchecked ? { pastWorkUnchecked: true as const } : {}) };
    }
    const stored = { schemaVersion: 1, companyId: input.companyId, published: input.offer.published, revision,
      ...body, statementVersion: input.offer.statementVersion, acceptedByUid: input.uid, updatedAtIso: atIso, ...auto, bookingUrl,
      ...profile.fields, ...offerRobotFieldsForSave(input.offer, prior),
      ...(markFetch ? { [MARK_FETCH_FIELD]: markFetch } : {}),
      ...(input.offer.published ? { publishedAtIso: typeof prior?.publishedAtIso === "string" ? prior.publishedAtIso : atIso }
        : typeof prior?.publishedAtIso === "string" ? { publishedAtIso: prior.publishedAtIso } : {}),
      // Offers 2 and 3 stay as they were (owner, 2026-11-30).
      ...(priorMore.length ? { moreOffers: priorMore, morePublished } : {}) };
    tx.set(ref, stored);
    // A published offer may now fit jobs that no offer fit before: the sweep walks the jobs (`siteOfferNotice.ts`).
    if (input.offer.published) markSiteOfferNoticesDue(tx, atIso);
    return { ok: true, offer: pilotOfferViewOf(stored)!, ...(profile.unchecked ? { pastWorkUnchecked: true as const } : {}) };
  // Once committed, the site's pages read the published offers again at once, and the public list on its next request
  // (`companyProfiles.ts`).
  }).finally(() => { forgetPublishedOffers(); resetPublicCompaniesCache(); });
}

/**
 * The robots one offer uses as a save stores them (owner, 2026-12-01): the list sent, under a statement that lists them
 * (the schema refuses it under any other), from the closed list; absent, the offer's own list as it was, if it had one.
 * Never part of the offer's revision: the robots are not its terms, so a site's request and "Agree to meet as soon as a
 * site asks" stand when only they change.
 */
export function offerRobotFieldsForSave(offer: PilotOfferInput, own: Data | undefined): { robotKinds?: ReturnType<typeof robotKindsOf> } {
  if (offer.robotKinds !== undefined && pilotOfferStatementLists(offer.statementVersion)) return { robotKinds: robotKindsOf(offer.robotKinds) };
  return Array.isArray(own?.robotKinds) ? { robotKinds: robotKindsOf(own!.robotKinds) } : {};
}

/**
 * The model name check over the past-work lines a save stores (E-3, owner 2026-11-29; `screenCompanyProfileLine`): the
 * lines sent, or those kept from the stored offer when none are sent, so a line stored before this check is read at the
 * company's next save. Only for a save the rule-based screening and the booking link check let through (a refused save
 * spends nothing), under a statement that lists past work. Each distinct line is read once, as the company's own words
 * with its own name as "the company" (`profileTextForNameCheck`). `cleared` holds the digest of each line read clean;
 * a name found refuses the save with the rule-based screening's sentence.
 */
export async function pastWorkNameCheck(input: { companyId: string; offer: PilotOfferInput }):
  Promise<{ cleared: ReadonlySet<string>; refusal?: "profile_name" }> {
  const cleared = new Set<string>();
  if (!pilotOfferStatementLists(input.offer.statementVersion)) return { cleared };
  const store = requireDb();
  const [company, prior] = await Promise.all([store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId).get(),
    store.collection(PILOT_OFFERS_COLLECTION).doc(input.companyId).get()]).then(docs => docs.map(doc => doc.data()));
  if (!companyMayOffer(input.companyId, company)) return { cleared };
  const typedLink = input.offer.bookingUrl;
  if (typedLink && typedLink.trim() && !acceptedBookingUrl(typedLink, company?.website)) return { cleared };
  const fields = profileFieldsForSave(input.offer, prior, company);
  if (!fields.ok) return { cleared };
  const identity = companyIdentityOf(company);
  const texts = [...new Set(sanitizePastWork(fields.fields.pastWork).map(entry => profileTextForNameCheck(entry.line, identity)))];
  const reads = await Promise.all(texts.map(async text => ({ text, read: await screenCompanyProfileLine(input.companyId, text) })));
  if (reads.some(item => item.read === "named")) return { cleared, refusal: "profile_name" };
  for (const item of reads) if (item.read === "clear") cleared.add(companyProfileLineKey(item.text));
  return { cleared };
}

/**
 * The robots and past work a save stores (spec 10), or why not. Under a statement that lists them (`.2`): each sent
 * field replaces what was stored, screened (`profileTextProblem`: no contact detail in a model or a line, and no name
 * in a line) and each link on the company's own website (`acceptedOwnSiteUrl`); an absent field is kept. The page's
 * opaque address is generated once and kept (`publicSlug`). Under `.1`: what was stored is kept, never shown, until the
 * company saves under `.2` again.
 */
export function profileFieldsForSave(offer: PilotOfferInput, prior: Data | undefined, company: Data | undefined,
  cleared: ReadonlySet<string> = new Set()): { ok: true; fields: Data; unchecked: boolean } | { ok: false; reason: ProfileRefusal } {
  const kept: Data = Object.fromEntries(["robots", "pastWork", "pastWorkChecked", "publicSlug"].filter(field => prior?.[field] !== undefined)
    .map(field => [field, prior![field]]));
  if (!pilotOfferStatementLists(offer.statementVersion)) return { ok: true, fields: kept, unchecked: false };
  const identity = companyIdentityOf(company);
  let robots = kept.robots === undefined ? { kinds: [], models: [] } : sanitizeOfferRobots(kept.robots);
  if (offer.robots) {
    if (offer.robots.models.some(model => profileTextProblem(model, identity, { names: false }) !== null)) return { ok: false, reason: "profile_contact" };
    robots = sanitizeOfferRobots(offer.robots);
  }
  let pastWork = kept.pastWork === undefined ? [] : sanitizePastWork(kept.pastWork);
  if (offer.pastWork) {
    const entries: Data[] = [];
    for (const entry of offer.pastWork) {
      const problem = profileTextProblem(entry.line, identity, { names: true });
      if (problem) return { ok: false, reason: problem === "contact" ? "profile_contact" : "profile_name" };
      const typed = typeof entry.url === "string" && entry.url.trim() ? entry.url : null;
      const url = typed ? acceptedOwnSiteUrl(typed, company?.website) : null;
      if (typed && !url) return { ok: false, reason: "past_work_link" };
      const line = entry.line.replace(/\s+/g, " ").trim();
      // A form that knows nothing of how long an entry ran (an offer form loaded before 2026-12-16) keeps what the stored
      // entry with the same other facts says.
      const same = entry.months === undefined && entry.running === undefined ? pastWork.find(held => held.kind === entry.kind
        && held.robot === entry.robot && held.year === entry.year && held.line === line) : undefined;
      const months = same ? same.months : entry.months, running = same ? same.running : entry.running;
      entries.push({ kind: entry.kind, robot: entry.robot, year: entry.year, line, url,
        ...(typeof months === "number" ? { months } : {}), ...(running === true ? { running: true } : {}) });
    }
    pastWork = sanitizePastWork(entries);
  }
  const publicSlug = typeof kept.publicSlug === "string" && COMPANY_SLUG.test(kept.publicSlug) ? kept.publicSlug
    : `c-${randomBytes(10).toString("hex")}`;
  // E-3: the digest of each line the model name check cleared at this save (`pastWorkNameCheck`), read as the company's
  // record holds its name now; a line it did not clear is stored for the company's form and shown to nobody.
  const keyOf = (line: string) => companyProfileLineKey(profileTextForNameCheck(line, identity));
  const pastWorkChecked = [...new Set(pastWork.map(entry => keyOf(entry.line)).filter(key => cleared.has(key)))];
  const unchecked = pastWork.some(entry => !cleared.has(keyOf(entry.line)));
  return { ok: true, fields: { robots, pastWork, pastWorkChecked, publicSlug }, unchecked };
}

/* ------------------------------------------------------------------ what the site sees */

/** The opaque reference the site's page and its press carry for one offer on one job: never the company's id. */
export function pilotOfferRef(jobId: string, companyId: string): string {
  const secret = String(process.env.TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET || "").trim();
  const message = `pilot-offer:${jobId}:${companyId}`;
  const digest = secret ? createHmac("sha256", secret).update(message).digest("hex") : createHash("sha256").update(message).digest("hex");
  return `p-${digest.slice(0, 32)}`;
}

/** The company's name and website as an applicant row shows them (`applicantShownToSite`), or null: never a contact detail. */
export function offerCompanyShownToSite(company: Data | undefined): { name: string; website: string | null } | null {
  const name = typeof company?.company === "string" ? company.company.trim().slice(0, 120) : "";
  if (!name) return null;
  const stated = typeof company?.website === "string" ? company.website.trim().slice(0, 300) : null;
  if (applicantNameHoldsContactDetails(name, stated)) return null;
  return { name, website: applicantWebsiteOrigin(stated) };
}

/**
 * The job's facts the fit reads: the site's answers, the reading's kind, the keyword type, the more exact kind its brief
 * read from the description, the state on record and the kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), none for any kind.
 */
export async function pilotFitJobOf(record: Data, taskFamily: string): Promise<PilotFitJob> {
  const [{ companyStateOf }, { olderJobCardBasis }] = await Promise.all([import("./companyJobPage"), import("./olderJobCard")]);
  // An older job listed as its card only (`olderJobCard.ts`) is matched on its kind alone: its answers, its video's
  // reading and its place below the country are not shared, so no fit is read from them.
  if (olderJobCardBasis(record) !== null) return { kind: null, taskFamily, facts: null, usState: null };
  const robotKinds = robotPreferenceOf(record);
  return { ...await pilotFitJobKindsOf(record, taskFamily), facts: readJobFacts(record),
    usState: await companyStateOf(record).catch(() => null), ...(robotKinds.length ? { robotKinds } : {}) };
}

/**
 * The job's kind as an offer names it (`pilotJobTypeOf`), read from the record exactly as the fit reads it
 * (`pilotFitJobOf`): the reading's kind, the keyword type and the more exact kind the brief read from the description; an
 * older job listed as its card only by its keyword type alone. Null when nothing says. The site's own page shows "This
 * kind of job today" by it (`JobKindToday.tsx`).
 */
export async function pilotJobTypeOfRecord(record: Data, taskFamily: string): Promise<OfferJobType | null> {
  const fit = await pilotFitJobKindsOf(record, taskFamily);
  return pilotJobTypeOf(fit.kind, fit.taskFamily, fit.descriptionKind ?? null);
}

/**
 * The kinds the fit reads (`pilotFitJobOf`): the reading's kind, the keyword type and the more exact kind the job's brief
 * read from the description (folding laundry, sorting, packing and kitting, food portioning), read by the fit only where
 * the video names no kind or only "other" (`pilotJobTypeOf`). An older job listed as its card only: its keyword type alone.
 */
async function pilotFitJobKindsOf(record: Data, taskFamily: string): Promise<Pick<PilotFitJob, "kind" | "taskFamily" | "descriptionKind">> {
  const { olderJobCardBasis } = await import("./olderJobCard");
  if (olderJobCardBasis(record) !== null) return { kind: null, taskFamily };
  const { storedJobBriefOf } = await import("./jobBrief");
  const descriptionKind = storedJobBriefOf(record)?.descriptionKind ?? null;
  return { kind: jobReadingOf(record)?.kind ?? null, taskFamily, ...(descriptionKind ? { descriptionKind } : {}) };
}

const instant = (value: unknown): string | null =>
  typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;

/**
 * A site's request recorded before the emailed-link rule (decision 1, owner 2026-11-29; finding I-2): still waiting on the
 * company, with no mark that its press passed the rule (`siteProofHeld`, written by `requestPilot` for a press the route
 * let through), on a job that needs it (`siteProofHolds`: not one proven by its signed-in account, nor an internal test
 * job). It may have been pressed from the link the start form handed a stranger's browser, so it is read as no request:
 * the site's card offers its button again, the company's Confirm waits, and the site's next press records it afresh.
 */
export function pressedBeforeEmailedLinkRule(request: Data | undefined, job: Data | undefined | null): boolean {
  return Boolean(request) && request!.origin !== "company" && request!.state === "requested" && request!.siteProofHeld !== true
    && !(job && (isInternalTestJob(job) || posterProvenByAccount(job)));
}

/**
 * Where a stored request stands, with the company's own answer after it: Need more details reads `question`, Not a fit
 * reads `declined`, each only while the request is still waiting on the company. `cancelReason`: the job's introduction
 * to this company is cancelled now (`jobIntroductionGate.ts`), for that reason; a request stored `confirmed` then reads
 * `refused`, as the introduction it records did not go ahead. Null while the introduction stands or there is none.
 */
export function pilotRequestStateOf(request: Data, answer: Data | undefined, introduced = false,
  cancelReason: string | null = null): PilotRequestState {
  const stored = request.state === "confirmed" || request.state === "refused" || request.state === "ended" ? request.state
    : request.state === "offered" ? "offered" : "requested";
  if (stored === "confirmed" && cancelReason !== null) return "refused";
  if (stored === "confirmed") return stored;
  // The site met the company under Applicants instead (a sent offer, a request the company answered through its form,
  // or one refused before): the introduction stands, so it reads as made, with its sheet (stress test 2026-11-29).
  if (introduced) return "confirmed";
  // Asked, and the company did not answer in time (`pilotRequestWaits.ts`, X-5): ended, whatever it answers later.
  if (stored === "refused" || stored === "ended") return stored;
  const since = stored === "offered" ? instant(request.offeredAtIso) : instant(request.requestedAtIso);
  const answeredAfter = instant(answer?.updatedAtIso) && since && String(answer!.updatedAtIso) >= since;
  if (answeredAfter && answer?.state === "declined") return "declined";
  if (answeredAfter && answer?.state === "needs_something") return "question";
  return stored;
}

/**
 * The company's answer on this job now is "Not a fit" (`declined`; owner, 2026-11-30, friction audit S2-5): its offer is
 * not requestable. The site's card says so in place of "Request this deployment" (`pilotOffersForSite`) and the press is
 * refused (`requestPilot`), so a page read before the answer emails no one. A changed answer brings the button back. An
 * offer the company sent is read as before: its own state says where it stands.
 */
export function answerSaysNotAFit(answer: Data | null | undefined): boolean {
  return answer?.state === "declined";
}

/**
 * The job's introduction to this company as it is now: none on record, standing (asked for and not cancelled), or
 * cancelled by the gate (`jobIntroductionGate.ts`) with its reason, and whether `requestIntroduction` may make it again
 * for that reason (`RETRYABLE_CANCEL_REASONS`). Read from the introduction record each time, never copied.
 */
export type IntroductionOutcome = { kind: "none" } | { kind: "stands" } | { kind: "cancelled"; reason: string; retryable: boolean };
export function introductionOutcomeOf(intro: Data | undefined): IntroductionOutcome {
  if (!intro) return { kind: "none" };
  if (typeof intro.cancelledAtIso !== "string") return { kind: "stands" };
  const reason = typeof intro.cancelReason === "string" ? intro.cancelReason : "";
  return { kind: "cancelled", reason, retryable: RETRYABLE_CANCEL_REASONS.has(reason) };
}
async function introductionOutcome(jobId: string, companyId: string, tx?: Tx): Promise<IntroductionOutcome> {
  const ref = requireDb().collection(JOBS).doc(jobId).collection("introductions").doc(companyId);
  return introductionOutcomeOf((await (tx ? tx.get(ref) : ref.get())).data());
}
const cancelReasonOf = (outcome: IntroductionOutcome) => outcome.kind === "cancelled" ? outcome.reason : null;

/** Whether an introduction to this company stands on this job (asked for and not cancelled). Reads only. */
async function introductionStands(jobId: string, companyId: string, tx?: Tx): Promise<boolean> {
  return (await introductionOutcome(jobId, companyId, tx)).kind === "stands";
}

/** When the introduction to this company on this job was made (its company email was sent), else null. Reads only. */
export async function introductionMadeAtIso(jobId: string, companyId: string, tx?: Tx): Promise<string | null> {
  const store = requireDb();
  const read = (ref: FirebaseFirestore.DocumentReference) => (tx ? tx.get(ref) : ref.get()).then(snap => snap.data());
  const intro = await read(store.collection(JOBS).doc(jobId).collection("introductions").doc(companyId));
  if (!intro || typeof intro.cancelledAtIso === "string") return null;
  const { CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const row = await read(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(introductionCompanyKey(jobId, companyId, introductionAttemptOf(intro))));
  return row?.status === "sent" ? instant(row.sentAtIso) ?? instant(intro.requestedAtIso) : null;
}

/** The pilot sheet, only once the introduction is made: the site's own sentence and rule, and the terms as of the request. */
export function pilotSheetOf(request: Data, words: { sentence: string; done: string | null }): PilotSheet | null {
  const snapshot = sanitizePilotOfferBody(request.offerSnapshot);
  const requestedAtIso = instant(request.requestedAtIso) ?? instant(request.offeredAtIso);
  if (!snapshot || !requestedAtIso) return null;
  return { sentence: words.sentence, done: words.done?.trim() ? words.done.trim() : null, terms: snapshot.terms, requestedAtIso };
}

/**
 * The offers the site's page shows (spec 3): every published offer of an approved deployment company under the current
 * Terms that fits the job on paper, and every offer the site already asked for, as it was then. Nothing for a job that
 * is not listed, or an internal test job (no real company may act on one). Reads only.
 *
 * `draft` (owner, 2026-11-28; 2026-11-29): a job not listed yet whose only missing piece is its listing (`teamJobAccess`
 * reasons `video_required`, `described_words_held`; the caller decides). The same fit, from the
 * site's own words and answers, marked `waitingForListing`: the page offers no request until the job is listed. Nothing
 * of the site is shared by this read.
 */
export async function pilotOffersForSite(jobId: string, record: Data, input: { taskFamily: string; listed: boolean;
  draft?: boolean;
  /**
   * A described job not listed yet (owner, 2026-11-29): a reworded sentence is the only thing
   * missing, not a video. The same fit, marked `waitingForListing`: no request until the job is listed.
   */
  describedWaiting?: boolean;
  activity?: SiteCompanyActivity; brief?: { summary?: unknown; successCriteria?: any } | null }): Promise<SitePilotOffers | null> {
  const draft = input.draft === true && !input.listed;
  if ((!input.listed && !draft) || isInternalTestJob(record)) return null;
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(jobId);
  const [published, requests, introductions, { introductionStatementVersionOf }, fitJob, { siteSentenceSource, siteSuccessRuleSource },
    { storedAliases, COMPANY_RESPONSES_COLLECTION, answerConsentsToIntroduction }] = await Promise.all([
    publishedOffersShown.get(),
    jobRef.collection(PILOT_REQUESTS_COLLECTION).limit(OFFER_READ_LIMIT).get(),
    jobRef.collection("introductions").limit(OFFER_READ_LIMIT).get(),
    import("./jobIntroductions"), pilotFitJobOf(record, input.taskFamily), import("./companyJobPage"), import("./jobCompanies")]);
  const { siteMarkFor } = await import("./companyMark");
  // The company's own website icon, only when Fullshift serves it for this offer now (`siteMarkFor`); never fails the read.
  const markOf = (companyId: string, company: Data | undefined) => siteMarkFor(companyId, company, offers.get(companyId), fitJob)
    .then(mark => mark ? { mark } : {}).catch(() => ({}));
  // "<n> deployments agreed on Fullshift" (owner, 2026-12-08), read only for a card that is shown; never fails the read.
  const deploymentsOf = (companyId: string) => import("./finalTerms").then(({ deploymentsAgreedFor }) => deploymentsAgreedFor(companyId))
    .then(deployments => deployments ? { deployments } : {}).catch(() => ({}));
  const requested = new Map(requests.docs.map(doc => [doc.id, doc.data() as Data]));
  const outcomes = new Map(introductions.docs.map(doc => [doc.id, introductionOutcomeOf(doc.data() as Data)]));
  const introduced = new Set([...outcomes].filter(([, outcome]) => outcome.kind === "stands").map(([id]) => id));
  const ids = [...new Set([...published.map(doc => doc.id), ...requested.keys()])].filter(id => COMPANY_ID.test(id)).sort();
  const offers = new Map(published.map(doc => [doc.id, doc.data() as Data]));
  const aliases = storedAliases(record);
  const words = { sentence: siteSentenceSource(input.brief), done: siteSuccessRuleSource(input.brief) || null };
  // One card per company, in id order, read together. A company with no request on this job is shown only when one of its
  // published offers fits, which is read from its offer alone: the companies whose offers do not fit are never read
  // (efficiency audit 2026-12-02, E2). The company's own record is read, fresh, for every card shown.
  // How fast the company answers an "Ask to meet" (`companyAnswerSpeed.ts`): none for the internal test company or one that
  // agrees to meet at once (its tag says that), and none where its records earn no label.
  const speedOf = async (companyId: string, company: Data | undefined): Promise<{ answersWithin?: AnswerSpeed }> => {
    if (hasInternalTestCompanyMarker(company) || isInternalTestCompanyRow(companyId, company)) return {};
    const chosenOffer = offerChosenForJob(offers.get(companyId), fitJob)?.offer;
    if (chosenOffer && autoIntroduceAgreement(chosenOffer.data, chosenOffer.body)) return {};
    const speed = await companyAnswerSpeed(companyId);
    return speed ? { answersWithin: speed } : {};
  };
  // The company's public page slug, when it has one (owner, 2026-12-16): the post page's pick names a company by it, and the
  // job page finds that company's card by it (`PickedCompanyBanner`). Nothing else of the offer's record.
  const slugOf = (companyId: string): { companySlug?: string } => {
    const slug = offers.get(companyId)?.publicSlug;
    return typeof slug === "string" && PUBLIC_COMPANY_SLUG.test(slug) ? { companySlug: slug } : {};
  };
  const cardOf = async (companyId: string): Promise<SitePilotOffer | null> => {
    // A request from before the emailed-link rule is read as none: the card offers its button again.
    const request = pressedBeforeEmailedLinkRule(requested.get(companyId), record) ? undefined : requested.get(companyId);
    // A company the site already accepted is met through its application, not offered again here. The one offer of the
    // company that fits this job (owner, 2026-11-30; `offerChosenForJob`).
    const chosen = request || introduced.has(companyId) ? null : offerChosenForJob(offers.get(companyId), fitJob);
    if (!request && !chosen) return null;
    const company = (await store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get()).data();
    const name = offerCompanyShownToSite(company);
    if (!name) return null;
    if (request) {
      const offer = sanitizePilotOfferBody(request.offerSnapshot);
      const requestedAtIso = instant(request.requestedAtIso);
      const offeredAtIso = request.origin === "company" ? instant(request.offeredAtIso) : null;
      if (!offer || (!requestedAtIso && !offeredAtIso)) return null;
      const answer = (await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(companyId).get()).data();
      const outcome = outcomes.get(companyId) ?? { kind: "none" as const };
      const state = pilotRequestStateOf(request, answer, introduced.has(companyId), cancelReasonOf(outcome));
      // A confirmed request whose introduction the gate cancelled: refused, for the introduction's own reason. The card
      // offers its button again when Applicants would (`projectSiteCompanyActivity`): a reason `requestIntroduction`
      // retries, the job listed, the company still able to offer, and an application on record that allows one.
      const cancelledNow = request.state === "confirmed" && outcome.kind === "cancelled";
      const refusal = state !== "refused" ? null : cancelledNow ? cancelReasonOf(outcome)
        : typeof request.refusal === "string" ? request.refusal : null;
      const retry = cancelledNow && outcome.retryable && input.listed && companyMayOffer(companyId, company)
        && answerConsentsToIntroduction(answer);
      const alias = aliases[companyId] ? `Company ${aliases[companyId]}` : null;
      const entry = alias ? input.activity?.entries.find(row => row.kind === "answered" && row.alias === alias) : undefined;
      const reason = state === "declined" && entry?.kind === "answered" ? entry.reason : undefined;
      const introducedAtIso = state === "confirmed" ? await introductionMadeAtIso(jobId, companyId) : null;
      const sheet = introducedAtIso ? pilotSheetOf(request, words) : null;
      return { offerRef: pilotOfferRef(jobId, companyId), company: name, offer, revision: pilotOfferRevision(offer),
        // What the fit left open, read from the terms the request holds; the robots never leave a fact open.
        unknown: pilotOfferFit(offer, fitJob, []).unknown, ...await markOf(companyId, company), ...await deploymentsOf(companyId),
        // The company's own standing statements, for the card's one line (spec 2026-12-09); `{}` when none may be shown.
        standsBehind: companyStatementsOf(company, Date.now()), ...slugOf(companyId),
        request: { state, ...(requestedAtIso ? { requestedAtIso } : {}), ...(offeredAtIso ? { offeredAtIso, origin: "company" as const } : {}),
          ...(reason ? { reason } : {}), ...(refusal ? { refusal } : {}), ...(retry ? { retry: true as const } : {}),
          ...(introducedAtIso ? { introducedAtIso } : {}), ...(sheet ? { sheet } : {}) }, ...await speedOf(companyId, company) };
    }
    if (!chosen || !companyMayOffer(companyId, company)) return null;
    const { offer: { body: offer, data: own }, fit } = chosen;
    // The company said Not a fit on this job (S2-5): the card stays, with no request, and its reason only as Applicants
    // shows it (cleared for the site, `companyWordsForSite`), else none.
    const notAFit = answerSaysNotAFit((await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(companyId).get()).data());
    const alias = notAFit && aliases[companyId] ? `Company ${aliases[companyId]}` : null;
    const entry = alias ? input.activity?.entries.find(row => row.kind === "answered" && row.alias === alias) : undefined;
    const reason = entry?.kind === "answered" && entry.state === "declined" ? entry.reason : undefined;
    // Only a boolean of the company's switch for that offer, for the tag: nothing else of it.
    return { offerRef: pilotOfferRef(jobId, companyId), company: name, offer, revision: pilotOfferRevision(offer), unknown: fit.unknown,
      ...(fit.weightPartly ? { weightPartly: true as const } : {}),
      ...(!notAFit && autoIntroduceAgreement(own, offer) ? { introducesAtOnce: true as const } : {}),
      ...(notAFit ? { notAFit: reason ? { reason } : {} } : {}),
      ...(notAFit ? {} : await speedOf(companyId, company)),
      ...await markOf(companyId, company), ...await deploymentsOf(companyId),
      // The company's own standing statements, for the card's one line (spec 2026-12-09); `{}` when none may be shown.
      standsBehind: companyStatementsOf(company, Date.now()), ...slugOf(companyId) };
  };
  const shown = (await Promise.all(ids.map(cardOf))).filter((card): card is SitePilotOffer => card !== null);
  return { offers: shown, introductionStatementVersion: await introductionStatementVersionOf(record),
    // A video is optional (owner, 2026-11-29): what a draft waits for is its listing, never a video.
    ...(draft ? { waitingForListing: true as const } : {}) };
}

/**
 * The site's applicant rows with the offer of the same company (spec 10): an answered row gains its company's `offerRef`
 * only when the row already shows that company's name (`applicant`, under a line that says the site sees it) and the
 * page shows its offer now, so the row's name opens the company's page. A row that reads only its alias is never tied to
 * a name this way. Nothing else changes.
 */
export async function linkApplicantsToOffers(jobId: string, record: Data, activity: SiteCompanyActivity, offers: SitePilotOffers):
  Promise<SiteCompanyActivity> {
  const shown = new Set(offers.offers.map(offer => offer.offerRef));
  const { storedAliases } = await import("./jobCompanies");
  const aliases = Object.entries(storedAliases(record));
  const refByAlias = new Map<string, string>();
  for (const [companyId, letter] of aliases) {
    if (!COMPANY_ID.test(companyId)) continue;
    const ref = pilotOfferRef(jobId, companyId);
    if (shown.has(ref)) refByAlias.set(`Company ${letter}`, ref);
  }
  return { ...activity, entries: activity.entries.map(entry => entry.kind === "answered" && entry.applicant && refByAlias.has(entry.alias)
    ? { ...entry, offerRef: refByAlias.get(entry.alias)! } : entry) };
}

/* ------------------------------------------------------------------ the site's request */

export type PilotRequestResult = { ok: true; requestedAtIso: string; already?: true;
    /**
     * Only when the site accepted an offer the company sent, or the company introduces as soon as a site asks: whether
     * the introduction was made, and why not.
     */
    introduced?: boolean; refusal?: string; introducedAtIso?: string }
  | { ok: false; reason: PilotRequestRefusal; statementVersion?: string };

/** The company an `offerRef` names on this job: a published offer or one already asked for. Null when none does. */
export async function companyForOfferRef(jobId: string, offerRef: string): Promise<string | null> {
  const store = requireDb();
  const [published, requests] = await Promise.all([
    publishedOfferRecords(store, OFFER_READ_LIMIT),
    store.collection(JOBS).doc(jobId).collection(PILOT_REQUESTS_COLLECTION).limit(OFFER_READ_LIMIT).get()]);
  const ids = new Set([...published, ...requests.docs].map(doc => doc.id).filter(id => COMPANY_ID.test(id)));
  return [...ids].find(id => pilotOfferRef(jobId, id) === offerRef) ?? null;
}

/** The company's address when it may be emailed about the site's request: keyed by it, and never suppressed. */
export async function requestEmailRecipient(tx: Tx, companyId: string, company: Data | undefined): Promise<string | null> {
  const store = requireDb();
  const email = String(company?.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || accessRecordId(email) !== companyId) return null;
  const blocked = (await tx.get(store.collection("email_suppressions").doc(email))).data();
  return emailAddressBlocked(blocked) ? null : email;
}

/**
 * The email to the company: the job's one-use link (`jobEmailUrl`, as the new-job email), and no figure. Its subject names
 * the job by its one title for companies, and its first line says which job and which of the company's offers, the one
 * the site asked for (owner-approved 2026-11-30, C2-8; `pilotRequestAboutLine`).
 */
export function pilotRequestEmail(params: { jobUrl: string; title?: string | null; kinds?: readonly OfferJobType[] }): { subject: string; body: string } {
  const about = pilotRequestAboutLine(params.title, params.kinds ?? []);
  return { subject: pilotRequestEmailSubject(params.title),
    body: [...(about ? [about, ""] : []), PILOT_REQUEST_EMAIL_BODY, "", "Open the job:", params.jobUrl, "", PILOT_REQUEST_EMAIL_LINE].join("\n") };
}

/**
 * The site's one press for one offer (owner link only; the route checks the link). One transaction re-reads the whole
 * sharing rule, the company, its offer and the fit, and writes the request and the company's email, all or nothing. A
 * second press finds the request and changes nothing. `statementVersion` is the introduction sentence the page showed
 * beside the button: it must be the one true for this job, and it is recorded for the introduction made on confirm.
 * `offerRevision` is the revision of the offer the page showed (`pilotOfferRevision`, owner 2026-11-30; finding E-6): an
 * offer whose terms changed since, or a press without one, is refused as `offer_changed` with nothing written, as Accept
 * refuses an answer changed since the page read it.
 */
export async function requestPilot(input: { requestId: string; offerRef: string; statementVersion: string; offerRevision?: string;
  /** The press passed the emailed-link rule (`siteProofHolds`, checked by the route): recorded on the request it writes. */
  siteProofHeld?: true },
  now: () => Date = () => new Date()): Promise<PilotRequestResult> {
  const store = requireDb();
  const companyId = await companyForOfferRef(input.requestId, input.offerRef);
  if (!companyId) return { ok: false, reason: "offer_unavailable" };
  const jobRef = store.collection(JOBS).doc(input.requestId);
  // The company sent its offer first: the site's press is the second agreement, and makes the introduction now.
  const sent = (await jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(companyId).get()).data();
  if (sent?.origin === "company" && sent.state === "offered") return acceptSentOffer({ ...input, companyId, sent }, now);
  // A confirmed request (asked, sent or introduced at once) whose introduction the gate cancelled: never "introduced" from
  // the stored state. For a reason `requestIntroduction` retries, the press makes it again as an Accept does; else it
  // says it was not made.
  if (sent?.state === "confirmed") {
    const outcome = await introductionOutcome(input.requestId, companyId);
    if (outcome.kind === "cancelled") return outcome.retryable ? acceptSentOffer({ ...input, companyId, sent, retry: true }, now)
      : { ok: true, requestedAtIso: String(sent.requestedAtIso ?? ""), introduced: false, refusal: outcome.reason };
  }
  const [{ introductionStatementVersionOf }, { CAPTURE_OUTBOX_COLLECTION }, { projectWebsiteCaptureRights },
    { COMPANY_RESPONSES_COLLECTION, answerConsentsToIntroduction }, { companyJobTitleFor }] = await Promise.all([
    import("./jobIntroductions"), import("./captureOutbox"), import("./websiteCaptureRights"), import("./jobCompanies"),
    import("./companyJobTitle")]);
  // The job's one title for companies, for the company's email about the request (C2-8; `companyJobTitle.ts`).
  const title = await companyJobTitleFor(input.requestId);
  type Pressed = PilotRequestResult | { ok: true; requestedAtIso: string; auto: { uid: string; statementVersion: string; offer: PilotOfferBody } }
    | { ok: true; requestedAtIso: string; applied: { statementVersion: string; answerAtIso: string; terms: PilotOfferTerms } }
    | { sentMeanwhile: Data };
  const pressed = await store.runTransaction(async (tx): Promise<Pressed> => {
    const stored = (await tx.get(jobRef)).data() ?? null;
    if (stored && (projectWebsiteCaptureRights(stored).consent_revoked || stored.capture_withdrawal)) return { ok: false, reason: "withdrawn" };
    const { record, access } = await loadCompanyJobAccess(input.requestId, stored, tx);
    if (!record || !access.listed || isInternalTestJob(record)) return { ok: false, reason: "not_listed" };
    const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(companyId);
    const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(pilotRequestEmailKey(input.requestId, companyId));
    const [prior, offerStored, company, intro, queued, answer] = [(await tx.get(requestRef)).data(),
      (await tx.get(store.collection(PILOT_OFFERS_COLLECTION).doc(companyId))).data(),
      (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data(),
      (await tx.get(jobRef.collection("introductions").doc(companyId))).data(), (await tx.get(outboxRef)).exists,
      (await tx.get(jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(companyId))).data()];
    // The company's Send committed after the read above (this transaction may be a retry after it): its offer stands and
    // this press is the second agreement, the site's Accept, never a request written over it (stress test 2026-11-29).
    if (prior?.origin === "company" && prior.state === "offered") return { sentMeanwhile: prior };
    // A request recorded before the emailed-link rule (decision 1, owner 2026-11-29; finding I-2) carries no mark that its
    // press passed it, and may be a stranger's: a press that passed it now records the request afresh, as a first press.
    const unproven = input.siteProofHeld === true && pressedBeforeEmailedLinkRule(prior, record);
    // A second press: the request stands as it is (a refused one may be asked again).
    if (prior && prior.state !== "refused" && instant(prior.requestedAtIso) && !unproven)
      return { ok: true, requestedAtIso: String(prior.requestedAtIso), already: true };
    if (intro && typeof intro.cancelledAtIso !== "string") return { ok: false, reason: "already_introduced" };
    // The company's answer now is Not a fit (S2-5): a press from a page read before it records nothing and emails no one.
    if (answerSaysNotAFit(answer)) return { ok: false, reason: "not_a_fit" };
    if (!anyOfferPublished(offerStored) || !companyMayOffer(companyId, company) || !offerCompanyShownToSite(company))
      return { ok: false, reason: "offer_unavailable" };
    // The one offer of the company that fits this job, as the site's page chose it (owner, 2026-11-30; `offerChosenForJob`).
    const chosen = offerChosenForJob(offerStored, await pilotFitJobOf(record, access.details.taskFamily));
    if (!chosen) return { ok: false, reason: "offer_unavailable" };
    const offer = chosen.offer.body;
    // The terms beside the button must be the offer's terms now: a page read before the company changed them is refused.
    if (input.offerRevision !== pilotOfferRevision(offer)) return { ok: false, reason: "offer_changed" };
    // The sentence beside the button must cover what this job gives (`introductionStatementVersionFor`, in force:
    // `introductionPressInForce`), and is recorded as pressed, for the introduction made on confirm.
    const trueVersion = await introductionStatementVersionOf(record);
    if (!introductionPressInForce(input.statementVersion, trueVersion))
      return { ok: false, reason: "statement_not_current", statementVersion: trueVersion };
    const statementVersion = input.statementVersion;
    // A company that already applied (owner, 2026-11-30; finding E-9): its Apply under its response line is its
    // agreement, so this press, the second, is the introduction, made as Accept makes it (`introduceApplied`).
    const applied = answerConsentsToIntroduction(answer);
    // A company that introduces as soon as a site asks: its Apply and the introduction follow this press, and the
    // email about the request is queued only if they do not go ahead (`introduceAtOnce`).
    const agreement = applied ? null : autoIntroduceAgreement(chosen.offer.data, offer);
    // Every read before any write, as a transaction requires.
    const recipient = queued || agreement || applied ? null : await requestEmailRecipient(tx, companyId, company);
    // The email's text twin, to a company whose texts are on (owner, 2026-11-28; `textOutbox.ts`): read before any write.
    const text = recipient ? await planRequestText(tx, input.requestId, companyId, company, outboxRef) : null;
    const requestedAtIso = now().toISOString();
    tx.set(requestRef, { schemaVersion: 1, offerRevision: pilotOfferRevision(offer), offerSnapshot: offer, requestedAtIso,
      introductionStatementVersion: statementVersion, state: "requested", ...(input.siteProofHeld ? { siteProofHeld: true } : {}) });
    // Its wait on the company: one reminder after 3 days, and the end after 14 (`pilotRequestWaits.ts`, X-5).
    recordPilotRequestWait(tx, { jobId: input.requestId, companyId, requestedAtIso });
    if (applied) return { ok: true, requestedAtIso, applied: { statementVersion, answerAtIso: String(answer?.updatedAtIso ?? ""),
      terms: offer.terms } };
    if (agreement) return { ok: true, requestedAtIso, auto: { ...agreement, offer } };
    if (recipient) { await queueRequestEmail(tx, input.requestId, companyId, company, recipient, outboxRef, { title, kinds: offer.kinds }); text?.(); }
    return { ok: true, requestedAtIso };
  });
  if ("sentMeanwhile" in pressed) return acceptSentOffer({ ...input, companyId, sent: pressed.sentMeanwhile }, now);
  if ("applied" in pressed) return introduceApplied({ requestId: input.requestId, companyId, requestedAtIso: pressed.requestedAtIso,
    ...pressed.applied }, now);
  if (!("auto" in pressed)) return pressed;
  return introduceAtOnce({ requestId: input.requestId, companyId, requestedAtIso: pressed.requestedAtIso, ...pressed.auto }, now);
}

/** The text twin of the company's email about the site's request (`textOutbox.ts`), planned in the caller's transaction. */
async function planRequestText(tx: Tx, requestId: string, companyId: string, company: Data | undefined,
  outboxRef: FirebaseFirestore.DocumentReference): Promise<(() => void) | null> {
  const { planTextAlert } = await import("./textOutbox");
  return planTextAlert(tx, { kind: "company_site_asked", requestId, recipientId: companyId, recipientRecord: company,
    emailKey: outboxRef.id });
}

/**
 * The company's email about the site's request, written in the caller's transaction to the address
 * `requestEmailRecipient` read in it (before any write, as a transaction requires): the job's title, read before the
 * transaction, and the kinds of the offer the site asked for (C2-8).
 */
async function queueRequestEmail(tx: Tx, requestId: string, companyId: string, company: Data | undefined, recipient: string,
  outboxRef: FirebaseFirestore.DocumentReference, about: { title: string | null; kinds: readonly OfferJobType[] }): Promise<void> {
  const [{ buildOutboxEntry }, { jobEmailUrl }, { companyJobUrl }, { CUSTOMER_JOB_EMAIL_IDENTITY }] = await Promise.all([
    import("./captureOutbox"), import("./jobAutoSend"), import("./jobCompanies"), import("./emailLayout")]);
  const message = pilotRequestEmail({ ...about, jobUrl: jobEmailUrl(companyJobUrl(requestId), requestId,
    { id: companyId, email: recipient, revision: typeof company?.decidedAtIso === "string" ? company.decidedAtIso : null }) });
  tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId, kind: PILOT_REQUEST_EMAIL_KIND,
    to: recipient, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
}

/**
 * The site's press on the offer of a company that introduces as soon as a site asks (owner, 2026-11-28). Both agreements
 * exist: the site's press under the introduction sentence true for this job, recorded on the request just written, and
 * the company's, given in advance on its offer under its response line (`autoIntroduceAgreement`). So this does what the
 * company's Confirm does (`confirmPilotRequest`): the Apply through `recordCompanyAnswer`, recorded under that line with
 * the uid of the person who turned the switch on, then `requestIntroduction` for the site's press, with its one billable
 * event. The request then records `auto: true`, and no email about it goes (the introduction's own two do). If either
 * step does not go ahead, the request stays `requested` with the reason, and the company's email about it is queued as
 * for any request: the company can still confirm by hand.
 */
async function introduceAtOnce(input: { requestId: string; companyId: string; requestedAtIso: string; uid: string;
  statementVersion: string; offer: PilotOfferBody }, now: () => Date): Promise<PilotRequestResult> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(input.requestId);
  const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const [{ COMPANY_RESPONSES_COLLECTION, storedAliases }, { requestIntroduction }] = await Promise.all([
    import("./jobCompanies"), import("./jobIntroductions")]);
  let refusal: string;
  try {
    const company = (await store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId).get()).data();
    const email = String(company?.email ?? "").trim().toLowerCase();
    const request = (await requestRef.get()).data();
    const answered = company && EMAIL.test(email) && accessRecordId(email) === input.companyId
      ? await applyFromOffer({ taskId: input.requestId, companyId: input.companyId, company, email, uid: input.uid,
        statementVersion: input.statementVersion }, input.offer, "auto")
      : { ok: false as const, error: "" };
    if (!answered.ok) refusal = "answer_refused";
    else {
      const [answer, job] = [(await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(input.companyId).get()).data(), (await jobRef.get()).data()];
      const letter = storedAliases(job)[input.companyId];
      const result = letter && answer ? await requestIntroduction({ requestId: input.requestId, alias: letter, actor: "site",
        statementVersion: String(request?.introductionStatementVersion ?? ""), answerAtIso: String(answer.updatedAtIso ?? ""),
        path: "auto", acceptedOfferTerms: input.offer.terms }) : { ok: false as const, reason: "not_interested" as const };
      if (result.ok) {
        const decidedAtIso = now().toISOString();
        await store.runTransaction(async tx => {
          const current = (await tx.get(requestRef)).data();
          if (!current || current.requestedAtIso !== input.requestedAtIso || current.state === "confirmed") return;
          tx.set(requestRef, { state: "confirmed", decidedAtIso, introducedAtIso: result.introducedAtIso, auto: true }, { merge: true });
        });
        return { ok: true, requestedAtIso: input.requestedAtIso, introduced: true, introducedAtIso: result.introducedAtIso };
      }
      refusal = result.reason;
    }
  } catch { refusal = "auto_introduction_failed"; }
  logger.info({ requestId: input.requestId, reason: refusal }, "The automatic introduction was not made; the request waits for the company");
  return waitForCompany(input, { autoRefusal: refusal });
}

/**
 * The site's press on the offer of a company that already applied (owner, 2026-11-30; finding E-9): both agreements
 * exist, the company's Apply under its response line and the site's press under the introduction sentence just recorded
 * on the request, so the introduction is made now by `requestIntroduction`, exactly as Accept makes it (its one billable
 * event, its two emails), recorded as Accept records it. If it does not go ahead, the request waits for the company, emailed as for
 * any request.
 */
async function introduceApplied(input: { requestId: string; companyId: string; requestedAtIso: string; statementVersion: string;
  answerAtIso: string; terms: PilotOfferTerms }, now: () => Date): Promise<PilotRequestResult> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(input.requestId);
  const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const [{ storedAliases }, { requestIntroduction }] = await Promise.all([import("./jobCompanies"), import("./jobIntroductions")]);
  let refusal: string;
  try {
    const letter = storedAliases((await jobRef.get()).data())[input.companyId];
    // The company applied and the site's press accepts it: recorded as Accept records it, so both emails say what happened
    // ("applied … accepted"), never that the company confirmed a request it never saw. What was accepted is the offer's
    // terms the site pressed beside, never the application's earlier estimate (owner decision 5, rule 2).
    const result = letter ? await requestIntroduction({ requestId: input.requestId, alias: letter, actor: "site",
      statementVersion: input.statementVersion, answerAtIso: input.answerAtIso, acceptedOfferTerms: input.terms })
      : { ok: false as const, reason: "not_interested" as const };
    if (result.ok) {
      const decidedAtIso = now().toISOString();
      await store.runTransaction(async tx => {
        const current = (await tx.get(requestRef)).data();
        if (!current || current.requestedAtIso !== input.requestedAtIso || current.state === "confirmed") return;
        tx.set(requestRef, { state: "confirmed", decidedAtIso, introducedAtIso: result.introducedAtIso,
          applied: true }, { merge: true });
      });
      return { ok: true, requestedAtIso: input.requestedAtIso, introduced: true, introducedAtIso: result.introducedAtIso };
    }
    refusal = result.reason;
  } catch { refusal = "applied_introduction_failed"; }
  logger.info({ requestId: input.requestId, reason: refusal }, "The introduction for a company that applied was not made; the request waits for it");
  return waitForCompany(input, { appliedRefusal: refusal });
}

/** Nothing is lost: the request waits for the company, and its email goes as for any request. */
async function waitForCompany(input: { requestId: string; companyId: string; requestedAtIso: string },
  why: { autoRefusal: string } | { appliedRefusal: string }):
  Promise<PilotRequestResult> {
  const store = requireDb();
  const requestRef = store.collection(JOBS).doc(input.requestId).collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const [{ CAPTURE_OUTBOX_COLLECTION }, { companyJobTitleFor }] = await Promise.all([import("./captureOutbox"), import("./companyJobTitle")]);
  const title = await companyJobTitleFor(input.requestId);
  await store.runTransaction(async tx => {
    const current = (await tx.get(requestRef)).data();
    const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(pilotRequestEmailKey(input.requestId, input.companyId));
    const [queued, company] = [(await tx.get(outboxRef)).exists,
      (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId))).data()];
    if (!current || current.requestedAtIso !== input.requestedAtIso || current.state !== "requested") return;
    const recipient = queued ? null : await requestEmailRecipient(tx, input.companyId, company);
    const text = recipient ? await planRequestText(tx, input.requestId, input.companyId, company, outboxRef) : null;
    tx.set(requestRef, why, { merge: true });
    if (recipient) { await queueRequestEmail(tx, input.requestId, input.companyId, company, recipient, outboxRef,
      { title, kinds: sanitizePilotOfferBody(current.offerSnapshot)?.kinds ?? [] }); text?.(); }
  });
  // The site's card reads as any request that waits for the company.
  return { ok: true, requestedAtIso: input.requestedAtIso };
}

/**
 * The site's Accept on an offer the company sent (Part 1, owner 2026-11-28). Both agreements then exist: the company's
 * Apply under its response line, given when it sent the offer, and the site's press under the introduction sentence true
 * for this job, checked here as `requestPilot` checks it. The introduction is made by `requestIntroduction`, exactly as
 * the company's Confirm makes it, with the same billable event; a refusal leaves the application standing under
 * Applicants. No company email is queued for it: the introduction's own emails go.
 */
async function acceptSentOffer(input: { requestId: string; companyId: string; sent: Data; statementVersion: string; offerRevision?: string;
  /** A confirmed request whose introduction was cancelled for a reason `requestIntroduction` retries: the site's new press. */
  retry?: true }, now: () => Date): Promise<PilotRequestResult> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(input.requestId);
  const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const [{ introductionStatementVersionOf, requestIntroduction }, { projectWebsiteCaptureRights },
    { COMPANY_RESPONSES_COLLECTION, storedAliases }] = await Promise.all([import("./jobIntroductions"),
    import("./websiteCaptureRights"), import("./jobCompanies")]);
  const stored = (await jobRef.get()).data() ?? null;
  if (stored && (projectWebsiteCaptureRights(stored).consent_revoked || stored.capture_withdrawal)) return { ok: false, reason: "withdrawn" };
  const { record, access } = await loadCompanyJobAccess(input.requestId, stored);
  if (!record || !access.listed || isInternalTestJob(record)) return { ok: false, reason: "not_listed" };
  if (await introductionStands(input.requestId, input.companyId)) return { ok: false, reason: "already_introduced" };
  // The offer stands while the company's answer is still the application it sent with it.
  const answer = (await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(input.companyId).get()).data();
  // On a retry the company's application on record is checked by `requestIntroduction` itself, as for Accept.
  if (!input.retry && (!answer || !INTRODUCIBLE_RESPONSE_STATES.includes(answer.state) || pilotRequestStateOf(input.sent, answer) !== "offered"))
    return { ok: false, reason: "offer_unavailable" };
  // In force as for `requestPilot`, and recorded as pressed.
  const trueVersion = await introductionStatementVersionOf(record);
  if (!introductionPressInForce(input.statementVersion, trueVersion))
    return { ok: false, reason: "statement_not_current", statementVersion: trueVersion };
  const statementVersion = input.statementVersion;
  // The terms the page showed beside the button are the ones this request holds (finding E-6): else nothing is written.
  if (input.offerRevision !== snapshotRevisionOf(input.sent)) return { ok: false, reason: "offer_changed" };
  const letter = storedAliases(record)[input.companyId];
  const requestedAtIso = now().toISOString();
  // What the emails say happened: the company sent its offer and the site accepted it; on a retry, the way the confirmed
  // request was first made (the site asked, and the company confirmed or its switch did).
  const path = input.sent.origin === "company" ? "sent" as const : input.sent.auto === true ? "auto" as const : "asked" as const;
  // What was accepted is the offer's terms this request holds, the ones the site pressed beside (owner decision 5, rule 2).
  const sentTerms = sanitizePilotOfferBody(input.sent.offerSnapshot)?.terms;
  const result = letter ? await requestIntroduction({ requestId: input.requestId, alias: letter, actor: "site", statementVersion,
    answerAtIso: String(answer?.updatedAtIso ?? ""), path, ...(sentTerms ? { acceptedOfferTerms: sentTerms } : {}) })
    : { ok: false as const, reason: "not_interested" as const };
  const decidedAtIso = now().toISOString();
  await store.runTransaction(async tx => {
    const current = (await tx.get(requestRef)).data();
    const standsNow = await introductionStands(input.requestId, input.companyId, tx);
    // Only the offer this press accepted; a confirmed one is never recast as refused. On a retry, only the confirmed
    // request this press found, and never recast as refused while an introduction stands (another press made it).
    if (!current || (input.retry ? current.requestedAtIso !== input.sent.requestedAtIso || current.state !== "confirmed"
      || (!result.ok && standsNow) : current.offeredAtIso !== input.sent.offeredAtIso || current.state === "confirmed")) return;
    tx.set(requestRef, { requestedAtIso, introductionStatementVersion: statementVersion,
      ...(result.ok ? { state: "confirmed", decidedAtIso, introducedAtIso: result.introducedAtIso }
        : { state: "refused", refusal: result.reason, decidedAtIso }) }, { merge: true });
  });
  if (!result.ok) logger.info({ requestId: input.requestId, reason: result.reason }, "A sent offer stands as an application; the introduction was not made");
  return result.ok ? { ok: true, requestedAtIso, introduced: true } : { ok: true, requestedAtIso, introduced: false, refusal: result.reason };
}

/** The company a row's id names, for the job it was queued for, or null. */
export function parsePilotRequestEmailKey(jobId: string, key: string | undefined): string | null {
  const prefix = `${PILOT_REQUEST_EMAIL_KIND}:${jobId}:`;
  const companyId = key?.startsWith(prefix) ? key.slice(prefix.length) : "";
  return COMPANY_ID.test(companyId) ? companyId : null;
}

/**
 * The outbox's check before it sends one (every other kind passes): the site's request still waits on the company, the
 * job is still listed and not withdrawn, the company may still offer and is still at the address its record is keyed
 * by, and that address is not suppressed. Reads only.
 */
export async function pilotRequestEmailIsCurrent(entry: { kind: string; requestId: string; to: string; idempotencyKey?: string },
  tx: Tx): Promise<boolean> {
  // The reminder about the same request (`pilotRequestWaits.ts`): the same check, and it must still be that request.
  if (entry.kind === PILOT_REQUEST_REMINDER_KIND) return pilotRequestWaitIsCurrent(entry, tx);
  // The site's email that its request ended unanswered (X2-8): that request still ended, and the email still holds.
  if (entry.kind === PILOT_REQUEST_ENDED_SITE_KIND) return pilotRequestEndedNoticeIsCurrent(entry, tx);
  if (entry.kind !== PILOT_REQUEST_EMAIL_KIND) return true;
  const companyId = parsePilotRequestEmailKey(entry.requestId, entry.idempotencyKey);
  if (!companyId || !db) return false;
  return pilotRequestStillWaits(tx, entry.requestId, companyId, entry.to);
}

/**
 * The site's request to this company still waits on it: the request reads `requested`, the job is still listed and not
 * withdrawn and not an internal test job, the company may still offer and is still at the address its record is keyed by
 * (`to`; with null, only whether the request itself waits), and that address is not suppressed. With `requestedAtIso`,
 * only that request. Reads only.
 */
export async function pilotRequestStillWaits(tx: Tx, jobId: string, companyId: string, to: string | null,
  requestedAtIso?: string): Promise<boolean> {
  if (!db) return false;
  const jobRef = db.collection(JOBS).doc(jobId);
  const job = (await tx.get(jobRef)).data();
  if (!job) return false;
  const request = (await tx.get(jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(companyId))).data();
  const company = (await tx.get(db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  const { COMPANY_RESPONSES_COLLECTION } = await import("./jobCompanies");
  const answer = (await tx.get(jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(companyId))).data();
  // Met under Applicants meanwhile: the introduction stands and the request no longer waits on the company.
  const stands = introductionOutcomeOf((await tx.get(jobRef.collection("introductions").doc(companyId))).data()).kind === "stands";
  const recipient = await requestEmailRecipient(tx, companyId, company);
  const { access } = await loadCompanyJobAccess(jobId, job, tx);
  const { projectWebsiteCaptureRights } = await import("./websiteCaptureRights");
  const waits = Boolean(request) && pilotRequestStateOf(request!, answer, stands) === "requested" && access.listed && !isInternalTestJob(job)
    // That very request, and one that passed the emailed-link rule (a request from before it waits for the site's new press).
    && (requestedAtIso === undefined || (request!.requestedAtIso === requestedAtIso && !pressedBeforeEmailedLinkRule(request, job)))
    && !projectWebsiteCaptureRights(job).consent_revoked && !job.capture_withdrawal;
  // Without an address, whether the request itself still waits; with one, whether an email about it may go there.
  return to === null ? waits
    : waits && companyMayOffer(companyId, company) && recipient !== null && recipient === String(to ?? "").trim().toLowerCase();
}

/* ------------------------------------------------------------------ the company's side */

/** The site's request as the company's job page reads it: its own terms as of the request, and nothing of the site. */
export async function companyPilotRequestOf(jobId: string, companyId: string, answer: Data | undefined):
  Promise<{ request: CompanyPilotRequest; stored: Data } | null> {
  const store = requireDb();
  const stored = (await store.collection(JOBS).doc(jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId).get()).data();
  const snapshot = sanitizePilotOfferBody(stored?.offerSnapshot);
  const requestedAtIso = instant(stored?.requestedAtIso);
  const offeredAtIso = stored?.origin === "company" ? instant(stored.offeredAtIso) : null;
  // A request that ended unanswered (X-5): the company is told nothing more, and its page reads no request.
  if (!stored || !snapshot || (!requestedAtIso && !offeredAtIso) || stored.state === "ended") return null;
  const outcome = await introductionOutcome(jobId, companyId);
  const state = pilotRequestStateOf(stored, answer, outcome.kind === "stands", cancelReasonOf(outcome));
  const introducedAtIso = state === "confirmed" ? await introductionMadeAtIso(jobId, companyId) : null;
  // A confirmed request whose introduction was cancelled is refused for the introduction's own reason.
  const refusal = state !== "refused" ? null : stored.state === "confirmed" ? cancelReasonOf(outcome)
    : typeof stored.refusal === "string" ? stored.refusal : null;
  return { stored, request: { state, ...(requestedAtIso ? { requestedAtIso } : {}),
    ...(offeredAtIso ? { offeredAtIso, origin: "company" as const } : {}), terms: snapshot.terms,
    ...(refusal !== null ? { refusal } : {}),
    // Cancelled for a reason it cannot be made again after: the site's page offers no button, so the company's line
    // must not say the site can still accept (`pilotCompanyRefusedLine`).
    ...(state === "refused" && stored.state === "confirmed" && outcome.kind === "cancelled" && !outcome.retryable ? { final: true as const } : {}),
    ...(introducedAtIso ? { introducedAtIso } : {}),
    ...(instant(stored.decidedAtIso) ? { decidedAtIso: String(stored.decidedAtIso) } : {}) } };
}

/**
 * The company's Apply that goes with its offer: under the response line the page showed, carrying the offer's earliest
 * start and how it charges after the first stage. An earlier application keeps its own words and details; the offer fills
 * only what it left out. The Apply emails the site as any application does (`company_answered`).
 */
async function applyFromOffer(input: { taskId: string; companyId: string; company: Data; email: string; uid: string;
  statementVersion: string }, snapshot: PilotOfferBody, offerSource: OfferDecisionSource): Promise<{ ok: true } | { ok: false; error: string }> {
  const store = requireDb();
  const { COMPANY_RESPONSES_COLLECTION } = await import("./jobCompanies");
  const prior = (await store.collection(JOBS).doc(input.taskId).collection(COMPANY_RESPONSES_COLLECTION).doc(input.companyId).get()).data();
  const applied = prior && INTRODUCIBLE_RESPONSE_STATES.includes(prior.state) && prior.recordedBy === "company";
  const kept = applied && prior.details && typeof prior.details === "object" ? prior.details as Data : {};
  // An offer that does not state its earliest start carries none (first-yes design, 2026-12-14).
  const startWindow = kept.startWindow ?? snapshot.terms.earliestStart;
  const details = { ...kept, ...(startWindow !== undefined ? { startWindow } : {}),
    chargeModel: kept.chargeModel ?? snapshot.terms.afterPilot };
  const { recordCompanyAnswer } = await import("./companyAnswer");
  const answered = await recordCompanyAnswer({ taskId: input.taskId, companyId: input.companyId, company: input.company,
    email: input.email, submittedBy: input.uid, state: "interested", inputs: applied && typeof prior.inputs === "string" ? prior.inputs : "",
    statementVersion: input.statementVersion, details, internalTestCompany: false, offerSource });
  return answered.ok ? { ok: true } : { ok: false, error: answered.error ?? "" };
}

export type PilotConfirmResult = { ok: true; introduced: boolean; refusal?: string }
  | { ok: false; reason: "no_request" | "answer_refused"; error?: string };

/**
 * The company's Confirm on a job whose site asked for its pilot (spec addendum A2): an ordinary Apply under the company's
 * response line, carrying the offer's earliest start and how it charges after a pilot, then the introduction for the
 * site's press. A company that confirms with no request is told to apply instead; it is never introduced without one.
 */
/** The company's answer when the site's request was recorded before the emailed-link rule (decision 1, owner 2026-11-29). */
export const PILOT_CONFIRM_SITE_MUST_ASK_AGAIN = "The site has to ask for your deployment offer again before you can confirm it.";

export async function confirmPilotRequest(input: { taskId: string; companyId: string; company: Data; email: string; uid: string;
  statementVersion: string }, now: () => Date = () => new Date()): Promise<PilotConfirmResult> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(input.taskId);
  const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const { COMPANY_RESPONSES_COLLECTION, storedAliases } = await import("./jobCompanies");
  const request = (await requestRef.get()).data();
  const snapshot = sanitizePilotOfferBody(request?.offerSnapshot);
  // An offer the company sent itself waits for the site: there is no press of the site's to confirm.
  if (!request || !snapshot || !instant(request.requestedAtIso) || request.origin === "company" || request.state === "ended")
    return { ok: false, reason: "no_request" };
  // The site's press must have passed the emailed-link rule (`pressedBeforeEmailedLinkRule`): a request recorded before it
  // waits, with nothing written, until the site asks again from a browser that opened an emailed link.
  if (pressedBeforeEmailedLinkRule(request, (await jobRef.get()).data()))
    return { ok: false, reason: "answer_refused", error: PILOT_CONFIRM_SITE_MUST_ASK_AGAIN };
  // Confirmed before: introduced while its introduction stands; one the gate cancelled is reported as not made, for its
  // reason. Making it again is the site's to ask (`RETRYABLE_CANCEL_REASONS`): its card offers its button for that.
  if (request.state === "confirmed") {
    const outcome = await introductionOutcome(input.taskId, input.companyId);
    return outcome.kind === "cancelled" ? { ok: true, introduced: false, refusal: outcome.reason } : { ok: true, introduced: true };
  }
  // (1) The Apply.
  const answered = await applyFromOffer(input, snapshot, "asked");
  if (!answered.ok) return { ok: false, reason: "answer_refused", error: answered.error };
  // (2) The introduction for the site's earlier press, under the sentence it was shown and recorded with it.
  const [answer, job] = [(await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(input.companyId).get()).data(), (await jobRef.get()).data()];
  const letter = storedAliases(job)[input.companyId];
  const { requestIntroduction } = await import("./jobIntroductions");
  const result = letter && answer ? await requestIntroduction({ requestId: input.taskId, alias: letter, actor: "site",
    statementVersion: String(request.introductionStatementVersion ?? ""), answerAtIso: String(answer.updatedAtIso ?? ""),
    path: "asked", acceptedOfferTerms: snapshot.terms }) : { ok: false as const, reason: "not_interested" as const };
  const decidedAtIso = now().toISOString();
  await store.runTransaction(async tx => {
    const current = (await tx.get(requestRef)).data();
    // Another press may have confirmed meanwhile: a confirmed request is never recast as refused.
    if (!current || current.requestedAtIso !== request.requestedAtIso || current.state === "confirmed") return;
    tx.set(requestRef, result.ok ? { state: "confirmed", decidedAtIso, introducedAtIso: result.introducedAtIso }
      : { state: "refused", refusal: result.reason, decidedAtIso }, { merge: true });
  });
  if (!result.ok) logger.info({ requestId: input.taskId, reason: result.reason }, "A pilot confirmation stands as an application; the introduction was not made");
  return result.ok ? { ok: true, introduced: true } : { ok: true, introduced: false, refusal: result.reason };
}

export type PilotSendResult = { ok: true; offeredAtIso: string; already?: true }
  | { ok: true; introduced: boolean; refusal?: string; confirmed: true }
  | { ok: false; reason: PilotSendRefusal | "answer_refused"; error?: string };

/**
 * Everything a sent offer needs, read in the caller's transaction as `requestPilot` reads it: the company may offer, its
 * offer is published, the job is listed, not an internal test job, not withdrawn, no introduction to this company stands,
 * and the offer fits the job on paper. Reads only.
 */
async function sentOfferCheck(tx: Tx, taskId: string, companyId: string):
  Promise<{ ok: true; offer: PilotOfferBody } | { ok: false; reason: PilotSendRefusal }> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(taskId);
  const { projectWebsiteCaptureRights } = await import("./websiteCaptureRights");
  const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  if (!companyMayOffer(companyId, company)) return { ok: false, reason: "company_not_approved" };
  const offerStored = (await tx.get(store.collection(PILOT_OFFERS_COLLECTION).doc(companyId))).data();
  if (!anyOfferPublished(offerStored)) return { ok: false, reason: "no_offer" };
  const stored = (await tx.get(jobRef)).data() ?? null;
  if (stored && (projectWebsiteCaptureRights(stored).consent_revoked || stored.capture_withdrawal)) return { ok: false, reason: "withdrawn" };
  const { record, access } = await loadCompanyJobAccess(taskId, stored, tx);
  if (!record || !access.listed || isInternalTestJob(record)) return { ok: false, reason: "not_listed" };
  if (await introductionStands(taskId, companyId, tx)) return { ok: false, reason: "already_introduced" };
  // The one offer of the company that fits this job (owner, 2026-11-30; `offerChosenForJob`).
  const chosen = offerChosenForJob(offerStored, await pilotFitJobOf(record, access.details.taskFamily));
  if (!chosen) return { ok: false, reason: "offer_does_not_fit" };
  return { ok: true, offer: chosen.offer.body };
}

/**
 * "Send my offer" (Part 1, owner 2026-11-28): the company sends its published offer to a job that fits it, with one press.
 * That press is the company's agreement: an Apply through `recordCompanyAnswer` under the response line the page showed
 * (which emails the site as any application does), then the request record with the offer as it is now, waiting for the
 * site's Accept (`acceptSentOffer`). If the site already asked for this offer, both agreements exist and this is the
 * company's Confirm (`confirmPilotRequest`). Idempotent: a second press on an offer that stands changes nothing. Never an
 * introduction by itself, and no other email.
 */
export async function sendPilotOffer(input: { taskId: string; companyId: string; company: Data; email: string; uid: string;
  statementVersion: string }, now: () => Date = () => new Date()): Promise<PilotSendResult> {
  const store = requireDb();
  const jobRef = store.collection(JOBS).doc(input.taskId);
  const requestRef = jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(input.companyId);
  const { COMPANY_RESPONSES_COLLECTION } = await import("./jobCompanies");
  const prior = (await requestRef.get()).data();
  // The site asked first: both agreements exist once the company applies, so this is the company's Confirm.
  const asConfirm = async (): Promise<PilotSendResult> => {
    const confirmed = await confirmPilotRequest(input, now);
    return confirmed.ok ? { ok: true, introduced: confirmed.introduced, confirmed: true, ...(confirmed.refusal ? { refusal: confirmed.refusal } : {}) }
      : { ok: false, reason: confirmed.reason === "answer_refused" ? "answer_refused" : "no_offer", error: confirmed.error };
  };
  // A request that ended unanswered (X-5) no longer stands: the company's offer is sent afresh.
  if (prior && prior.origin !== "company" && instant(prior.requestedAtIso) && prior.state !== "ended") return asConfirm();
  if (prior?.origin === "company" && prior.state === "confirmed") {
    // Introduced while its introduction stands; one the gate cancelled is reported as not made, for its reason.
    const outcome = await introductionOutcome(input.taskId, input.companyId);
    return outcome.kind === "cancelled" ? { ok: true, introduced: false, refusal: outcome.reason, confirmed: true }
      : { ok: true, introduced: true, confirmed: true };
  }
  if (prior?.origin === "company" && prior.state === "offered" && instant(prior.offeredAtIso)) {
    const answer = (await jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(input.companyId).get()).data();
    if (pilotRequestStateOf(prior, answer) === "offered" && INTRODUCIBLE_RESPONSE_STATES.includes(answer?.state))
      return { ok: true, offeredAtIso: String(prior.offeredAtIso), already: true };
  }
  const checked = await store.runTransaction(tx => sentOfferCheck(tx, input.taskId, input.companyId));
  if (!checked.ok) return checked;
  // (1) The Apply, under the line the page showed beside the button.
  const answered = await applyFromOffer(input, checked.offer, "sent");
  if (!answered.ok) return { ok: false, reason: "answer_refused", error: answered.error };
  // (2) The record of the offer as sent, after the whole rule is read again.
  const recorded = await store.runTransaction(async (tx): Promise<PilotSendResult | "site_asked"> => {
    const again = await sentOfferCheck(tx, input.taskId, input.companyId);
    const current = (await tx.get(requestRef)).data();
    if (!again.ok) return again;
    // The site asked meanwhile: its request stands, and nothing is written over it.
    if (current && current.origin !== "company" && instant(current.requestedAtIso) && current.state !== "ended") return "site_asked";
    const offeredAtIso = now().toISOString();
    tx.set(requestRef, { schemaVersion: 1, origin: "company", offerRevision: pilotOfferRevision(again.offer),
      offerSnapshot: again.offer, offeredAtIso, state: "offered" });
    return { ok: true, offeredAtIso };
  });
  // Both agreements now exist (the site's press and this Apply): the company's Confirm, as when the site asked first. Its
  // Apply repeats this one unchanged, so `recordCompanyAnswer` writes nothing for it.
  return recorded === "site_asked" ? asConfirm() : recorded;
}

/**
 * The company's own published offer when it fits this job on paper and nothing has passed between them on it: no request
 * either way and no introduction (the company's job page, `pilotOfferFit`). Only the company's own terms. Reads only.
 */
export async function companyOfferFitFor(jobId: string, companyId: string, record: Data, taskFamily: string):
  Promise<{ terms: PilotOfferBody["terms"] } | null> {
  const store = requireDb();
  const [offerStored, company, request] = await Promise.all([
    store.collection(PILOT_OFFERS_COLLECTION).doc(companyId).get().then(snap => snap.data()),
    store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(snap => snap.data()),
    store.collection(JOBS).doc(jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId).get()]);
  if (!anyOfferPublished(offerStored) || (request.exists && request.data()?.state !== "ended") || !companyMayOffer(companyId, company))
    return null;
  if (await introductionStands(jobId, companyId)) return null;
  // The one offer of the company that fits this job (owner, 2026-11-30; `offerChosenForJob`).
  const chosen = offerChosenForJob(offerStored, await pilotFitJobOf(record, taskFamily));
  return chosen ? { terms: chosen.offer.body.terms } : null;
}

/**
 * A company's own published offers, read once for its job list, each with the robots it is matched on: none unless it may
 * offer (owner, 2026-11-30: up to three).
 */
export async function companyListOffers(companyId: string): Promise<OfferForFit[]> {
  const store = requireDb();
  const [offerStored, company] = await Promise.all([store.collection(PILOT_OFFERS_COLLECTION).doc(companyId).get().then(snap => snap.data()),
    store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(snap => snap.data())]);
  return companyPublishedOffers(offerStored, companyId, company);
}

/** What a job card adds for the company's own monthly figure (owner, 2026-12-16): numbers only, under neutral keys. */
export interface JobHoursMarks {
  /** The site's exact hours a week, from the numbers it typed for its estimate (`job_numbers`). */
  weekHours?: number;
  /** The site's hours-a-week band (`hoursPerWeek`), only when there is no exact number. */
  weekHoursBand?: string;
  /** The least and most hourly rate among the robots of the company's offer that fits the job, when it charges by robot. */
  ownHourly?: { low: number; high: number };
}

/**
 * The job's hours a week as the site gave them: the exact number when it typed one, else its band; never the pay, which
 * never leaves the site's browser. The exact number counts only while it still agrees with the site's answer to the hours
 * question: the site can change or remove that answer on the job page, which leaves `job_numbers` as it was at posting
 * (review of 2026-12-16), and a company must not be shown hours the site has since changed.
 */
export function jobHoursMarksOf(record: Data): Pick<JobHoursMarks, "weekHours" | "weekHoursBand"> {
  const band = hoursPerWeekOf(record);
  const exact = jobNumbersOf(record).weekHours;
  if (typeof exact === "number" && band !== null && jobNumberBands({ weekHours: exact }).hoursPerWeek === band) return { weekHours: exact };
  return band ? { weekHoursBand: band } : {};
}

/**
 * The company's own hourly rate range for a job: of its published offers that fit the job on paper, the one whose kinds
 * include the job's kind, else the first (as `offerChosenForJob` picks); only when that offer's site pays by robot and a
 * robot has an hourly rate.
 */
export function ownHourlyOf(offers: readonly OfferForFit[], fitJob: PilotFitJob): JobHoursMarks["ownHourly"] | undefined {
  const fitting = offers.filter(offer => pilotOfferFit(offer.body, fitJob, offer.robotKinds).fits);
  const type = pilotJobTypeOf(fitJob.kind, fitJob.taskFamily, fitJob.descriptionKind ?? null);
  const chosen = (type ? fitting.find(offer => offer.body.kinds.includes(type)) : undefined) ?? fitting[0];
  if (!chosen || chosen.body.terms.sitePays.kind !== "by_robot") return undefined;
  const hourly = (chosen.body.terms.fleet ?? []).flatMap(robot => typeof robot.rates?.hour === "number" ? [robot.rates.hour] : []);
  return hourly.length ? { low: Math.min(...hourly), high: Math.max(...hourly) } : undefined;
}

/**
 * One job card's marks for that company (`/api/site-worlds/tasks`): whether its offer fits the job on paper, what has
 * passed between them on it, from its own request record and the job's introduction to it, and the one tag for what the
 * company already did on the job (owner-approved, C-13, 2026-11-30: `jobCardTagOf`, from its own answer, its "Ask for a
 * video", its offer and the introduction). And the company's standing on it, for its home's rows and Find jobs' filter
 * (owner-approved, C2-5, 2026-11-30; `client/src/lib/companyHome.ts`): `waiting` while the site's request waits on its
 * Confirm (as the request's own email reads it, `pilotRequestStateOf`), `new` for the "Fits your offer" tag (nothing
 * passed), `introduced` for the "Introduced" tag. Nothing of the site.
 */
export async function companyListMarks(jobId: string, companyId: string, record: Data, taskFamily: string, offers: readonly OfferForFit[]):
  Promise<{ offerFit?: "fits"; offerState?: "asked" | "sent" | "introduced"; tag?: JobCardTag; tagAtIso?: string;
    standing?: CompanyJobStanding; noSiteAnswer?: true; siteSeen?: true } & JobHoursMarks> {
  const store = requireDb();
  if (isInternalTestJob(record)) return {};
  const jobRef = store.collection(JOBS).doc(jobId);
  const [request, outcome, answer, videoAsk] = await Promise.all([
    jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(companyId).get().then(snap => snap.data()),
    introductionOutcome(jobId, companyId),
    jobRef.collection("robotTeamInterest").doc(companyId).get().then(snap => snap.data()),
    import("./videoAsks").then(({ VIDEO_ASKS_COLLECTION }) => jobRef.collection(VIDEO_ASKS_COLLECTION).doc(companyId).get())
      .then(snap => snap.data()).catch(() => undefined)]);
  // A confirmed request whose introduction was cancelled reads as refused: no tag, as for any refused request.
  const cancelledConfirmed = request?.state === "confirmed" && outcome.kind === "cancelled";
  const offerState = (request?.state === "confirmed" && !cancelledConfirmed) || (request && outcome.kind === "stands") ? "introduced" as const
    : request?.origin === "company" && request.state === "offered" ? "sent" as const
    : request && request.origin !== "company" && request.state !== "refused" && request.state !== "ended" && !cancelledConfirmed
      ? "asked" as const : undefined;
  // Fits when any of the company's published offers fits on paper (owner, 2026-11-30: each offer matched on its own), the
  // site's robot preference included (owner, 2026-12-01).
  const fitJob = offers.length ? await pilotFitJobOf(record, taskFamily) : null;
  const fits = fitJob !== null && anyOfferFits(offers, fitJob);
  // Introduced once the company's introduction email has gone (`introductionMadeAtIso`), as its job page and the site's
  // page count it; before that its own latest action stands.
  const made = outcome.kind === "stands" ? await introductionMadeAtIso(jobId, companyId) : null;
  const tagged = jobCardTagOf({ introduced: made !== null,
    answer: typeof answer?.state === "string" ? { state: answer.state, atIso: instant(answer.updatedAtIso) } : null,
    videoAskedAtIso: instant(videoAsk?.askedAtIso),
    offer: offerState === "sent" ? { state: "sent", atIso: instant(request?.offeredAtIso) }
      : offerState === "asked" ? { state: "asked", atIso: instant(request?.requestedAtIso) } : null, fits });
  // The site asked and the company has not answered (no Confirm, Need more details or Not a fit); a request from before
  // the emailed-link rule waits for the site to ask again, not on the company (`confirmPilotRequest` refuses it).
  const waiting = tagged?.tag !== "introduced" && Boolean(request) && request!.origin !== "company"
    && pilotRequestStateOf(request!, answer, outcome.kind === "stands", cancelReasonOf(outcome)) === "requested"
    && !pressedBeforeEmailedLinkRule(request, record);
  const standing: CompanyJobStanding | null = tagged?.tag === "introduced" ? "introduced" : waiting ? "waiting"
    : tagged?.tag === "fits" ? "new" : null;
  // An application the site has not decided on for fourteen days, and no introduction under way (C2-10).
  const noSiteAnswer = outcome.kind !== "stands" && noSiteAnswerYet(tagged);
  // When the tag's own step happened, from the company's own records (owner, 2026-12-01: its home's timeline): its answer,
  // its "Ask for a video", its sent offer, the site's request it waits on (its job page says the day), the introduction.
  const tagAtIso = tagged?.tag === "introduced" ? made ?? undefined : tagged?.atIso ?? undefined;
  // What the job is worth at the company's own rate (owner, 2026-12-16): the job's hours and the fitting offer's hourly
  // rates, as numbers; the company's page works out the month. Only the company sees it.
  const ownHourly = fitJob && fits ? ownHourlyOf(offers, fitJob) : undefined;
  return { ...(fits ? { offerFit: "fits" as const } : {}), ...(offerState ? { offerState } : {}), ...(tagged ? { tag: tagged.tag } : {}),
    ...jobHoursMarksOf(record), ...(ownHourly ? { ownHourly } : {}),
    ...(tagAtIso ? { tagAtIso } : {}), ...(standing ? { standing } : {}), ...(noSiteAnswer ? { noSiteAnswer: true as const } : {}),
    // The site opened its page after the application and has not met the company yet (`siteSawApplication.ts`).
    ...(outcome.kind !== "stands" && siteSeenAtOf(answer) ? { siteSeen: true as const } : {}) };
}
