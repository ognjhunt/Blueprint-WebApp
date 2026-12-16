/**
 * The deployment offers a person sees once they have described a job of a kind, before posting it
 * (`GET /api/public/job-offers?kind=`; the row is `JobOfferRow` in `client/src/lib/jobOffers.ts`).
 *
 * owner, 2026-12-16: a company's rate shows once a person has described a job of a kind the company takes; the public
 * company list (`/api/public/companies`) still carries no terms.
 *
 * Fail closed (2026-12-16): an offer is given only when the statement it was published under says a person who describes a
 * job sees its terms before posting (`pilotOfferStatementShowsBeforePosting`). No statement in force says that, so for now
 * this read returns no company; the owner decides the wording.
 *
 * Who is shown: only a company the public list shows (`readListed`: `isListable`, which holds `companyMayOffer` and
 * `offerCompanyShownToSite`, the two a site's job page asks before it shows an offer). One row per company, its first
 * published offer (by offer number) whose kinds take the kind; a company with none is left out. The offer is matched on
 * its kind only: no site's facts are read here, so its limits (weight, places) go with it for the page to read.
 *
 * What is shown: the public slug, the name and icon as the list card has them, the offer's robots, the offer itself and a
 * count of its shown past work of the kind. Never its id, a contact detail, its booking link or anything of a site.
 *
 * Read at most once a minute per process, for every kind at once (`cachedPublicJobOffers`), and emptied with the public
 * list when an offer is saved (`resetPublicCompaniesCache`): no Firestore read per request.
 */
import type { RobotKind } from "../../client/src/lib/companyProfiles";
import type { JobOfferRow } from "../../client/src/lib/jobOffers";
import { pilotOfferStatementShowsBeforePosting, sanitizePilotOfferBody, type OfferJobType, type PilotOfferBody } from "../../client/src/lib/pilotOffers";
import { cachedPublicJobOffers } from "./companyProfileCache";
import { offerRobotsForFit, publishedOffersOf } from "./companyOffers";
import { publicMarkUrl, readListed, shownProfileFields } from "./companyProfiles";
import { offerCompanyShownToSite } from "./pilotOffers";

/** A listed company as this read keeps it for a minute: only what a row may carry, nothing else of its records. */
interface JobOfferSource {
  slug: string;
  name: string;
  markUrl?: string;
  /** Its published offers, offer 1 first, each with its own robots. */
  offers: Array<{ body: PilotOfferBody; robots: RobotKind[] }>;
  /** The kind of each past-work entry its page shows now (`shownProfileFields`). */
  pastWorkKinds: OfferJobType[];
}

async function readSources(): Promise<JobOfferSource[]> {
  const listed = await readListed();
  const sources = await Promise.all(listed.map(async (row): Promise<JobOfferSource | null> => {
    const shown = offerCompanyShownToSite(row.company);
    if (!shown) return null;
    // Only an offer whose own statement says a person who describes a job sees its terms before posting
    // (`pilotOfferStatementShowsBeforePosting`); none does yet, so this read gives no offer until the owner decides.
    const offers = publishedOffersOf(row.offer).filter(offer => pilotOfferStatementShowsBeforePosting(offer.data.statementVersion))
      .flatMap(offer => {
      const body = sanitizePilotOfferBody(offer.body);
      return body ? [{ body, robots: offerRobotsForFit(row.offer, offer) }] : [];
    });
    return { slug: row.slug, name: shown.name, ...await publicMarkUrl(row.companyId, row.company, row.slug), offers,
      pastWorkKinds: shownProfileFields(row.offer, row.company).pastWork.map(entry => entry.kind) };
  }));
  return sources.filter((source): source is JobOfferSource => source !== null);
}

/** The rows for one kind of job, most confirmed past work of the kind first, then most past work of the kind, then name. */
export async function publicJobOffers(kind: OfferJobType): Promise<JobOfferRow[]> {
  const sources = await cachedPublicJobOffers(readSources);
  const rows = sources.flatMap((source): JobOfferRow[] => {
    const offer = source.offers.find(entry => entry.body.kinds.includes(kind));
    if (!offer) return [];
    return [{ slug: source.slug, name: source.name, ...(source.markUrl ? { markUrl: source.markUrl } : {}), robots: [...offer.robots],
      offer: offer.body, pastWorkOfKind: source.pastWorkKinds.filter(entry => entry === kind).length, pastWorkConfirmed: 0 }];
  });
  return rows.sort((a, b) => b.pastWorkConfirmed - a.pastWorkConfirmed || b.pastWorkOfKind - a.pastWorkOfKind
    || a.name.localeCompare(b.name, "en") || a.slug.localeCompare(b.slug));
}
