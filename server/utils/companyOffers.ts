/**
 * A deployment company's offers (owner, 2026-11-30: "Up to 3 offers: one per kind of job, each with its own limits and
 * terms; a site sees the one that fits its job").
 *
 * One record per company, `pilotOffers/{companyId}`, as before: offer 1 in its top-level fields, exactly as a single offer
 * was stored, so every offer saved before is offer 1 with no step for anyone; offers 2 and 3 in `moreOffers`, each with
 * the same offer fields (kinds, limits, terms, published, revision, statement version, who saved it and when, and its own
 * "introduce at once" choice); `morePublished` says whether any of them is published, so the published offers are found
 * with two single-field queries (`publishedOfferRecords`). The company's own fields (booking link, robots, past work, its
 * public page, its icon) stay at the top, once.
 *
 * Each offer is matched on its own (`pilotOfferFit.ts`). For one job a site sees one offer of a company: of the published
 * offers that fit, the one whose kinds include the job's kind, else the first (`offerChosenForJob`). Requests, "Agree to
 * meet", "introduce at once", revisions and billable events then work for that offer exactly as for a single offer.
 */
import { pilotJobTypeOf, pilotOfferFit, type PilotFit, type PilotFitJob } from "../../client/src/lib/pilotOfferFit";
import { OFFER_STATES_NOT_STATED, pilotOfferStatementLists, sanitizePilotOfferBody, type PilotOfferBody, type PilotOfferStates } from "../../client/src/lib/pilotOffers";
import { offerRobotKinds, robotKindsOf, type RobotKind } from "../../client/src/lib/companyProfiles";

type Data = Record<string, any>;
/** The most offers a company publishes. */
export const MAX_COMPANY_OFFERS = 3;
export type OfferIndex = 1 | 2 | 3;
/** One offer of a company: its number, its own stored fields (offer 1: the whole record) and its well-formed body. */
export type StoredOffer = { index: OfferIndex; data: Data; body: PilotOfferBody };

/** Every well-formed offer the record holds, offer 1 first. A malformed one is skipped, never shown. */
export function storedOffersOf(stored: Data | undefined): StoredOffer[] {
  if (!stored) return [];
  const offers: StoredOffer[] = [];
  const first = sanitizePilotOfferBody(stored);
  if (first) offers.push({ index: 1, data: stored, body: first });
  const more: unknown[] = Array.isArray(stored.moreOffers) ? stored.moreOffers.slice(0, MAX_COMPANY_OFFERS - 1) : [];
  more.forEach((entry, at) => {
    const body = entry && typeof entry === "object" ? sanitizePilotOfferBody(entry) : null;
    if (body) offers.push({ index: (at + 2) as OfferIndex, data: entry as Data, body });
  });
  return offers;
}

export const publishedOffersOf = (stored: Data | undefined): StoredOffer[] =>
  storedOffersOf(stored).filter(offer => offer.data.published === true);
export const anyOfferPublished = (stored: Data | undefined): boolean => publishedOffersOf(stored).length > 0;
/**
 * The published offers whose own statement lists the company for anyone to see (`pilotOfferStatementLists`): the only
 * ones a public list or page is built from. An offer under `.1` says who sees it, and that is not anyone.
 */
export const listingOffersOf = (stored: Data | undefined): StoredOffer[] =>
  publishedOffersOf(stored).filter(offer => pilotOfferStatementLists(offer.data.statementVersion));

/** Whether an offer's robots are said under a statement that lists them: the record's (offer 1's) or the offer's own. */
export const offerListsRobots = (record: Data, own: Data) =>
  pilotOfferStatementLists(record.statementVersion) || pilotOfferStatementLists(own.statementVersion);

/**
 * The robots one offer is matched on against a site's robot preference (owner, 2026-12-01; `robotPreference.ts`): the
 * robots it uses (`offerRobotKinds`: its own, else its company's as saved), under a statement that lists them, exactly the
 * robots its company's form and public page show. None otherwise: an offer that says no robot is unknown on robots for a
 * job whose site wants a kind, and still fits it (owner, 2026-12-02; `pilotOfferFit`).
 */
export function offerRobotsForFit(stored: Data | undefined, offer: StoredOffer): RobotKind[] {
  return stored && offerListsRobots(stored, offer.data) ? offerRobotKinds(offer.data, stored.robots) : [];
}

/** One published offer as the fit reads it: its body and the robots it is matched on. */
export interface OfferForFit { body: PilotOfferBody; robotKinds: RobotKind[] }
/** Every published offer of a record as the fit reads it (`offerRobotsForFit`), offer 1 first. */
export const publishedOffersForFit = (stored: Data | undefined): OfferForFit[] =>
  publishedOffersOf(stored).map(offer => ({ body: offer.body, robotKinds: offerRobotsForFit(stored, offer) }));
/** Whether a job fits any of these offers on paper, each matched on its own. */
export const anyOfferFits = (offers: readonly OfferForFit[], job: PilotFitJob): boolean =>
  offers.some(offer => pilotOfferFit(offer.body, job, offer.robotKinds).fits);

/**
 * The one offer of a company a site sees for its job: of its published offers that fit on paper, the one whose kinds
 * include the job's kind, else the first. Null when none fits.
 */
export function offerChosenForJob(stored: Data | undefined, job: PilotFitJob): { offer: StoredOffer; fit: PilotFit } | null {
  const fitting = publishedOffersOf(stored).map(offer => ({ offer, fit: pilotOfferFit(offer.body, job, offerRobotsForFit(stored, offer)) }))
    .filter(entry => entry.fit.fits);
  const type = pilotJobTypeOf(job.kind, job.taskFamily, job.descriptionKind ?? null);
  return (type ? fitting.find(entry => entry.offer.body.kinds.includes(type)) : undefined) ?? fitting[0] ?? null;
}

const OFFERS = "pilotOffers";
/**
 * Every record with a published offer: offer 1 published (`published`), or offer 2 or 3 (`morePublished`). Two
 * single-field queries, merged by company, in id order.
 */
export async function publishedOfferRecords(store: FirebaseFirestore.Firestore, limit: number, tx?: FirebaseFirestore.Transaction):
  Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const queries = [store.collection(OFFERS).where("published", "==", true).limit(limit),
    store.collection(OFFERS).where("morePublished", "==", true).limit(limit)];
  const results = tx ? [await tx.get(queries[0]), await tx.get(queries[1])] : await Promise.all(queries.map(query => query.get()));
  const byId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (const result of results) for (const doc of result.docs) if (!byId.has(doc.id)) byId.set(doc.id, doc);
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** The kinds and places a company's listing offers take together, for its public page (never its terms). */
export function publishedReach(stored: Data | undefined): { kinds: PilotOfferBody["kinds"]; states: PilotOfferStates } | null {
  const offers = listingOffersOf(stored);
  if (!offers.length) return null;
  const kinds = [...new Set(offers.flatMap(offer => offer.body.kinds))];
  // An offer that does not say where it works (first-yes design, 2026-12-14) leaves the company's places unspecified,
  // unless another of its offers takes every US state.
  const states: PilotOfferStates = offers.some(offer => offer.body.limits.states === "all_us") ? "all_us"
    : offers.some(offer => offer.body.limits.states === OFFER_STATES_NOT_STATED) ? OFFER_STATES_NOT_STATED
    : [...new Set(offers.flatMap(offer => offer.body.limits.states as string[]))].sort();
  return { kinds, states };
}

/**
 * The robots a company's page shows (owner, 2026-12-01): the robots of each listing offer together (`offerRobotKinds`:
 * its own, or for an offer saved before offers had their own, the company's robots as saved), in the form's order. With no
 * published offer (never listed), the company's robots as saved.
 */
export function publishedRobotKinds(stored: Data | undefined): RobotKind[] {
  if (!anyOfferPublished(stored)) return robotKindsOf(stored?.robots?.kinds);
  return robotKindsOf(listingOffersOf(stored).flatMap(offer => offerRobotKinds(offer.data, stored?.robots)));
}
