/**
 * A deployment company's page and the public list of companies (spec 10, owner 2026-11-28; the words and shapes are in
 * `client/src/lib/companyProfiles.ts`).
 *
 * Who is shown, and what:
 * - Listed (`/companies`, `/companies/:slug`, `isListable`): a company with an offer published under a statement that
 *   lists it (`listingOffersOf`; only those offers' kinds, places and robots are shown), that may offer now (`companyMayOffer`:
 *   approved, a deployment company, the current Terms, never Fullshift's internal test company), with a name a site may
 *   read (`offerCompanyShownToSite`). Its name, website, icon, the jobs it takes, where it works, its robots, its own
 *   past work and what sites marked on Fullshift. Never its terms, never a contact detail, never its id.
 * - For a site whose job fits (`siteOfferProfile`): the same, beside the offer's terms as the card shows them, for an
 *   offer the job's page shows right now; a company under `.1` has its header only, as `.1` says.
 *
 * Each free-text field (a robot model, a past-work line) was screened when saved (`profileFieldsForSave`) and is read
 * through the same checks against the company's record as it is now (`shownProfileText`): a line that fails is left
 * out, never shown changed. A past-work line is shown only when the model name check cleared it at a save
 * (`pastWorkChecked`, E-3): a line stored before that check, or one it could not read, is shown to nobody until the
 * company's next save clears it. No read here ever starts a pass.
 *
 * "On Fullshift" (`onBlueprintCounts`): a bounded read, not a counter document. The billable event of each introduction
 * (`billableEvents.ts`) is already written, voided and marked made in the very transactions that make, cancel and send
 * an introduction; reading it cannot drift from them, where a counter would need a write in each of those five paths
 * (the outbox's dispatch among them). One equality query on `companyId` (the automatic single-field index), at most
 * `COUNT_READ_LIMIT` events, then one read of each made introduction's record for the site's marks. A company has as
 * many events as introductions, so a page of the list costs one query and a few reads per card, and the list is cached
 * for a minute (`companyProfileCache.ts`). Numbers only: never a job, a place or a date.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import {
  COMPANIES_PAGE_SIZE, COMPANY_SLUG, ROBOT_KINDS, acceptedOwnSiteUrl, profileTextForNameCheck, profileTextProblem, sanitizeOfferRobots, sanitizePastWork,
  type CompanyCard, type CompanyListPage, type CompanyProfileView, type CompanyRecord, type OnBlueprintCounts, type RobotKind,
} from "../../client/src/lib/companyProfiles";
import type { DeploymentHistory } from "../../client/src/lib/finalTerms";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { companyMadeIntroductions } from "./billableEvents";
import { cachedCompanyCounts, cachedPublicCompanies, companyIdentityOf } from "./companyProfileCache";
import { emailDomain, sameOrganization, websiteHost } from "./companyCheck";
import { introductionAttemptOf } from "./jobIntroductionGate";
import { companyMayOffer, offerCompanyShownToSite, PILOT_OFFERS_COLLECTION } from "./pilotOffers";
import { listingOffersOf, publishedOfferRecords, publishedReach, publishedRobotKinds } from "./companyOffers";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { companyProfileLineKey } from "./freeTextScreening";
import { companyStatementsOf } from "./companyStatements";

type Data = Record<string, any>;
const COMPANY_ID = /^[a-f0-9]{64}$/;
/** Far above any real count of published offers, as the site's offer read (`pilotOffersForSite`). */
const OFFER_READ_LIMIT = 2000;
/** The most events read for one company's counts; far above any real count of introductions to one company. */
export const COUNT_READ_LIMIT = 500;

function requireDb() {
  if (!db) throw new Error("company_profile_store_unavailable");
  return db;
}

/** Whether the company is listed for anyone to see now (the rule at the top of this file). */
export function isListable(companyId: string, company: Data | undefined, offer: Data | undefined): boolean {
  // Any of its up to three offers published (owner, 2026-11-30; `companyOffers.ts`).
  return COMPANY_ID.test(companyId) && Boolean(offer) && listingOffersOf(offer).length > 0
    && typeof offer!.publicSlug === "string" && COMPANY_SLUG.test(offer!.publicSlug)
    && companyMayOffer(companyId, company) && offerCompanyShownToSite(company) !== null;
}

/**
 * The header's checked line: the approval's own check (`companyCheck.ts`), a work email at the website's domain. Read
 * from the record now; only a boolean leaves here, never the email.
 */
export function companyDomainChecked(company: Data | undefined): boolean {
  const email = typeof company?.email === "string" ? company.email : "";
  const host = websiteHost(typeof company?.website === "string" ? company.website : null);
  const domain = email.includes("@") ? emailDomain(email) : "";
  return Boolean(host && domain) && sameOrganization(domain, host!);
}

/** A company's own word as anyone may read it, or null: the save's screening, against its record as it is now. */
function shownProfileText(text: string, company: Data | undefined, names: boolean): boolean {
  try { return profileTextProblem(text, companyIdentityOf(company), { names }) === null; } catch { return false; }
}

/** The digests of the past-work lines the model name check cleared at a save (`pastWorkNameCheck`). */
function pastWorkCheckedOf(offer: Data | undefined): ReadonlySet<string> {
  return new Set(Array.isArray(offer?.pastWorkChecked) ? offer!.pastWorkChecked.filter((key: unknown) => typeof key === "string") : []);
}

/**
 * The robots and past work as shown: each model and line that still passes the screening, and nothing else; a past-work
 * line only once the model name check cleared it for the company's name as its record holds it now. The kinds of robot
 * are those of its published offers together (owner, 2026-12-01; `publishedRobotKinds`).
 */
export function shownProfileFields(offer: Data | undefined, company: Data | undefined) {
  const robots = sanitizeOfferRobots(offer?.robots);
  const checked = pastWorkCheckedOf(offer), identity = companyIdentityOf(company);
  return { robots: { kinds: publishedRobotKinds(offer), models: robots.models.filter(model => shownProfileText(model, company, false)) },
    pastWork: sanitizePastWork(offer?.pastWork).filter(entry => shownProfileText(entry.line, company, true)
      && checked.has(companyProfileLineKey(profileTextForNameCheck(entry.line, identity))))
      // A link still on the company's own website as its record holds it now (`acceptedOwnSiteUrl`); else no link.
      .map(entry => ({ ...entry, url: entry.url ? acceptedOwnSiteUrl(entry.url, company?.website) : null })) };
}

/**
 * What sites marked for one company, across every job: introductions that stand (made: the company's email sent, never
 * void, never a test), and of those the ones the site marked "Site visit" and "Deployment agreed". One per job: an
 * earlier attempt voided by a retry is never counted (`isMadeBillableEvent`), and only the introduction record's current
 * attempt is read for the marks. Reads only.
 */
export async function onBlueprintCounts(companyId: string): Promise<OnBlueprintCounts> {
  const store = requireDb();
  const made = new Map<string, number>();
  for (const { requestId, attempt } of await companyMadeIntroductions(companyId, COUNT_READ_LIMIT, store))
    made.set(requestId, Math.max(attempt, made.get(requestId) ?? -1));
  const counts = { introductions: 0, visits: 0, deployments: 0 };
  const intros = await Promise.all([...made].map(async ([requestId, attempt]) => ({ attempt,
    intro: (await store.collection("inboundRequests").doc(requestId).collection("introductions").doc(companyId).get()).data() })));
  for (const { attempt, intro } of intros) {
    if (!intro || typeof intro.cancelledAtIso === "string" || introductionAttemptOf(intro) !== attempt) continue;
    counts.introductions += 1;
    const progress = intro.progress && typeof intro.progress === "object" ? intro.progress as Data : {};
    if (typeof progress.visitAtIso === "string") counts.visits += 1;
    if (typeof progress.pilotAtIso === "string") counts.deployments += 1;
  }
  return counts;
}

/**
 * A listed company's record on Fullshift (spec 2026-12-09, "A company's record"), with the two blocks its page carried
 * before, unchanged: "On Fullshift" (`onBlueprintCounts`, which gives the meetings and visits) and the deployments agreed
 * (`companyDeploymentsOf`, which gives the rest from the same deployments its list shows, so a status never disagrees with
 * the count). A record is present only where it was counted: when the deployments cannot be read, the page lists none, as
 * before, and carries no record, so no count is ever a guess.
 */
export async function companyRecordOf(companyId: string, nowMs = Date.now()): Promise<{ onBlueprint: OnBlueprintCounts;
  deployments?: DeploymentHistory; record?: CompanyRecord }> {
  const onBlueprint = await onBlueprintCounts(companyId);
  const read = await import("./finalTerms").then(({ companyDeploymentsOf }) => companyDeploymentsOf(companyId, nowMs))
    .catch(error => { logger.warn({ error }, "A company's agreed deployments could not be read; its page lists none"); return null; });
  if (!read) return { onBlueprint };
  return { onBlueprint, deployments: read.history,
    record: { meetings: onBlueprint.introductions, visits: onBlueprint.visits, ...read.counts } };
}

/** The address of a listed company's icon on Fullshift, when a clean copy for its website's host is stored. */
export async function publicMarkUrl(companyId: string, company: Data | undefined, slug: string): Promise<{ markUrl: string } | {}> {
  try {
    const { companyOwnMark } = await import("./companyMark");
    const mark = await companyOwnMark(companyId, company);
    return mark ? { markUrl: `/api/public/companies/${slug}/mark?v=${mark.digest}` } : {};
  } catch { return {}; }
}

export interface Listed { companyId: string; company: Data; offer: Data; slug: string }

/** Whether the last read of the published offers stopped at its limit, so a company may be missing from the list. */
let listCutShort = false;

/** Every listed company, in name order. Reads only; also read by the job offers a described job sees (`publicJobOffers.ts`). */
export async function readListed(): Promise<Listed[]> {
  const store = requireDb();
  const published = await publishedOfferRecords(store, OFFER_READ_LIMIT);
  listCutShort = published.length >= OFFER_READ_LIMIT;
  const candidates = published.filter(doc => COMPANY_ID.test(doc.id) && listingOffersOf(doc.data()).length > 0);
  const rows = await Promise.all(candidates.map(async doc => ({ companyId: doc.id, offer: doc.data() as Data,
    company: (await store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(doc.id).get()).data() as Data | undefined })));
  return rows.filter((row): row is Listed & { company: Data } => isListable(row.companyId, row.company, row.offer))
    .map(row => ({ ...row, slug: String(row.offer.publicSlug) }))
    .sort((a, b) => offerCompanyShownToSite(a.company)!.name.localeCompare(offerCompanyShownToSite(b.company)!.name, "en")
      || a.slug.localeCompare(b.slug));
}

/** One card: exactly what the card shows. */
async function cardOf(row: Listed): Promise<CompanyCard> {
  // The kinds and places of every listing offer together (owner, 2026-11-30); never the terms.
  const offer = publishedReach(row.offer)!;
  const shown = offerCompanyShownToSite(row.company)!;
  const counts = await cachedCompanyCounts(row.companyId, () => onBlueprintCounts(row.companyId)).catch(error => {
    logger.warn({ error }, "A company's introductions could not be counted; its card says nothing about them");
    return null;
  });
  return { slug: row.slug, name: shown.name, kinds: offer.kinds, robots: shownProfileFields(row.offer, row.company).robots.kinds,
    states: offer.states, ...await publicMarkUrl(row.companyId, row.company, row.slug),
    ...(counts && counts.introductions > 0 ? { introductions: counts.introductions } : {}),
    // Its own standing statements, under a statement in force (spec 2026-12-09; `companyStatements.ts`).
    standsBehind: companyStatementsOf(row.company, Date.now()) };
}

export interface CompanyFilters { kind?: OfferJobType; robot?: RobotKind; state?: string }

/** Only the filters the list offers; anything else is dropped. */
export function companyFiltersOf(query: Record<string, unknown>): CompanyFilters {
  const one = (value: unknown) => typeof value === "string" ? value : undefined;
  const kind = one(query.kind), robot = one(query.robot), state = one(query.state)?.toUpperCase();
  return { ...(kind && (PILOT_OFFER_JOB_TYPES as readonly string[]).includes(kind) ? { kind: kind as OfferJobType } : {}),
    ...(robot && (ROBOT_KINDS as readonly string[]).includes(robot) ? { robot: robot as RobotKind } : {}),
    ...(state && US_STATE_CODES.includes(state) ? { state } : {}) };
}

const matches = (card: CompanyCard, filters: CompanyFilters) => (!filters.kind || card.kinds.includes(filters.kind))
  && (!filters.robot || card.robots.includes(filters.robot))
  // A company whose offers do not say where they work ("not_stated") is not listed under a state it never named.
  && (!filters.state || card.states === "all_us" || (Array.isArray(card.states) && card.states.includes(filters.state)));

const publicCards = () => cachedPublicCompanies(async () => Promise.all((await readListed()).map(cardOf)));

/**
 * Whether a company page exists, for the page's status code, from the list held for a minute, so a page view costs no
 * read of its own. `null` where the list cannot say (it was cut short at its limit).
 */
export async function companyPageListed(slug: string): Promise<boolean | null> {
  const cards = await publicCards();
  return cards.some(card => card.slug === slug) ? true : listCutShort ? null : false;
}

/** One page of the public list, filtered (`/api/public/companies`). The cards are read at most once a minute. */
export async function listPublicCompanies(filters: CompanyFilters, page: number): Promise<CompanyListPage> {
  const cards = await publicCards();
  const kept = cards.filter(card => matches(card, filters));
  const start = Math.max(0, page) * COMPANIES_PAGE_SIZE;
  const companies = kept.slice(start, start + COMPANIES_PAGE_SIZE);
  return { companies, total: kept.length, nextPage: start + COMPANIES_PAGE_SIZE < kept.length ? page + 1 : null };
}

/** The listed company a slug names, or null (any other slug, a company no longer listed). Reads only. */
export async function listedBySlug(slug: string, tx?: FirebaseFirestore.Transaction): Promise<Listed | null> {
  if (!COMPANY_SLUG.test(slug)) return null;
  const store = requireDb();
  const query = store.collection(PILOT_OFFERS_COLLECTION).where("publicSlug", "==", slug).limit(2);
  const found = await (tx ? tx.get(query) : query.get());
  if (found.docs.length !== 1) return null;
  const [doc] = found.docs;
  const offer = doc.data() as Data;
  const ref = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(doc.id);
  const company = (await (tx ? tx.get(ref) : ref.get())).data() as Data | undefined;
  return company && isListable(doc.id, company, offer) && offer.publicSlug === slug ? { companyId: doc.id, company, offer, slug } : null;
}

/** The listed company's whole page, as anyone may read it: never its terms. */
async function listedProfile(row: Listed, markUrl: { markUrl?: string }): Promise<CompanyProfileView> {
  const offer = publishedReach(row.offer)!;
  const shown = offerCompanyShownToSite(row.company)!;
  const fields = shownProfileFields(row.offer, row.company);
  return { name: shown.name, website: shown.website, domainChecked: companyDomainChecked(row.company), ...markUrl, listed: true,
    kinds: offer.kinds, states: offer.states, robots: fields.robots, pastWork: fields.pastWork,
    standsBehind: companyStatementsOf(row.company, Date.now()),
    // Deployments agreed under both statements, never anything of the site (owner, 2026-12-08; `finalTerms.ts`), and the
    // record counted from them (spec 2026-12-09).
    ...await companyRecordOf(row.companyId) };
}

/** `/api/public/companies/:slug`: the page of a listed company, or null for anything else. */
export async function publicCompanyProfile(slug: string): Promise<CompanyProfileView | null> {
  const row = await listedBySlug(slug);
  if (!row) return null;
  return listedProfile(row, await publicMarkUrl(row.companyId, row.company, row.slug));
}

/** The listed company's icon, when its digest is the one its page was given. */
export async function publicCompanyMark(slug: string, digest: string): Promise<Buffer | null> {
  const row = await listedBySlug(slug);
  if (!row) return null;
  const { companyOwnMark } = await import("./companyMark");
  const mark = await companyOwnMark(row.companyId, row.company);
  return mark && mark.digest === digest ? mark.bytes : null;
}

/**
 * The company behind an offer the site's job page shows right now (`siteOfferProfile`'s caller checks that): the header
 * for every company; the rest only when it is listed under `.2` now. `markUrl` is the offer's own icon address on this
 * job, as the card has it. Reads only.
 */
export async function siteOfferProfile(jobId: string, offerRef: string, markUrl: string | null): Promise<CompanyProfileView | null> {
  const store = requireDb();
  const { companyForOfferRef } = await import("./pilotOffers");
  const companyId = await companyForOfferRef(jobId, offerRef);
  if (!companyId) return null;
  const [company, offer] = await Promise.all([store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(snap => snap.data()),
    store.collection(PILOT_OFFERS_COLLECTION).doc(companyId).get().then(snap => snap.data())]);
  const shown = offerCompanyShownToSite(company);
  if (!shown) return null;
  const mark = markUrl ? { markUrl } : {};
  if (isListable(companyId, company, offer)) return listedProfile({ companyId, company: company!, offer: offer!, slug: String(offer!.publicSlug) }, mark);
  // The company's own standing statements go with its header: they say they are shown to a site with its offer.
  return { name: shown.name, website: shown.website, domainChecked: companyDomainChecked(company), ...mark, listed: false,
    standsBehind: companyStatementsOf(company, Date.now()) };
}
