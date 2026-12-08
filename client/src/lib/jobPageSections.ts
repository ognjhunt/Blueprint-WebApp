import { openFinalTerms } from "./finalTerms";
import { INTRODUCIBLE_RESPONSE_STATES, type SiteCompanyActivity } from "./companyResponses";
import type { SitePilotOffer, SitePilotOffers } from "./pilotOffers";

/**
 * The sections of a job page that a press waits in, by stable id (owner, 2026-11-30; friction audit S-11, X-8): an email
 * that asks for that press links to its section (`toSection`), and the page lands there (`useLandOnSection`).
 *
 * - The site's job page: `responses` (Applicants: an application to accept, a company's question to answer) and `offers`
 *   (the deployment offers that fit its job).
 * - The company's job page: `your-response` (its response to the job).
 */
export const SITE_RESPONSES_SECTION = "responses";
export const SITE_OFFERS_SECTION = "offers";
export const COMPANY_RESPONSE_SECTION = "your-response";
export const SITE_VISIT_PAGE_SECTION = "site-visit";
export type JobPageSection = typeof SITE_RESPONSES_SECTION | typeof SITE_OFFERS_SECTION | typeof COMPANY_RESPONSE_SECTION
  | typeof SITE_VISIT_PAGE_SECTION;

/** The link with the section's fragment, in place of any fragment it had. */
export function toSection(url: string, section: JobPageSection): string {
  const at = url.indexOf("#");
  return `${at === -1 ? url : url.slice(0, at)}#${section}`;
}

/**
 * One entry under Applicants waits on the site: an application it can accept (`canIntroduce`, not yet asked; a company
 * that sent its offer applied too, and its card carries the offer with "Accept this offer", `offerOfApplicant`), or a
 * company's question with no reply sent. Inside Applicants these come first, above the stepper, the comparison table and
 * the companies already met (owner, 2026-11-30; friction audit S2-6).
 */
export function entryWaitsOnSite(entry: SiteCompanyActivity["entries"][number]): boolean {
  // Final terms a company sent, and times it proposed for a site visit, that wait on the site's answer lead the page too (owner, 2026-12-08).
  return entry.kind === "answered" && (Boolean(openFinalTerms(entry.finalTerms?.versions)) || entry.siteVisit?.state === "proposed" || (!entry.company && (
    (entry.canIntroduce === true && entry.introductionPending !== true)
    || Boolean(entry.question && !entry.question.answer && entry.question.answerPending !== true && entry.question.answerLimit !== true))));
}

/** Something under Applicants waits on the site (`entryWaitsOnSite`). */
export function responsesToActOn(activity: SiteCompanyActivity | null | undefined): boolean {
  return Boolean(activity?.entries?.some(entryWaitsOnSite));
}

/**
 * One card per company (walk 2026-12-02, F3: a company that pressed "Send my offer" was listed twice, "Applied" with
 * Accept under Applicants and again among the offers with "Accept this offer", two presses for one meeting, with two
 * different price lines). The offer a company's Applicants card carries, which the offers that fit then leave out: the
 * card shows the company's name and the page shows that company's offer (`offerRef`, linked by the server only for a row
 * that already shows the name, `linkApplicantsToOffers`), the job is listed, and either
 * - the company sent the offer or the site asked for it (a request, whatever stands of it now), or
 * - nobody asked for it yet and the company applied, so the site can accept it now.
 * Never an offer nobody asked for whose company said Not a fit (S2-5): its "Said not a fit" card stays among the offers.
 * The card's one press is then the offer's (`requestPilot`, the same introduction by `requestIntroduction`).
 */
export function offerOfApplicant(entry: SiteCompanyActivity["entries"][number],
  pilot: SitePilotOffers | null | undefined): SitePilotOffer | null {
  if (entry.kind !== "answered" || !entry.offerRef || !pilot || pilot.waitingForListing) return null;
  const offer = pilot.offers.find(candidate => candidate.offerRef === entry.offerRef);
  if (!offer) return null;
  if (offer.request) return offer;
  return !offer.notAFit && entry.canIntroduce === true && INTRODUCIBLE_RESPONSE_STATES.includes(entry.state) ? offer : null;
}

/** The offers shown in their company's card under Applicants (`offerOfApplicant`), by reference. */
export function offersUnderApplicants(activity: SiteCompanyActivity | null | undefined,
  pilot: SitePilotOffers | null | undefined): ReadonlySet<string> {
  const refs = new Set<string>();
  for (const entry of Array.isArray(activity?.entries) ? activity!.entries : []) {
    const offer = entry && typeof entry === "object" ? offerOfApplicant(entry, pilot) : null;
    if (offer) refs.add(offer.offerRef);
  }
  return refs;
}

/**
 * An offer that fits has a press for the site: "Ask to meet" on an offer it has not asked for (unless its company said
 * Not a fit, S2-5), or "Accept this offer" on one a company sent (or on one whose introduction may be made again). The
 * same buttons `PilotOffers` shows; none while the job waits for its listing, and none for an offer its company's card
 * under Applicants carries (`activity`; that press waits under Applicants).
 */
export function offersToActOn(pilot: SitePilotOffers | null | undefined, activity?: SiteCompanyActivity | null): boolean {
  if (!pilot || pilot.waitingForListing) return false;
  const underApplicants = offersUnderApplicants(activity, pilot);
  return pilot.offers.some(offer => !underApplicants.has(offer.offerRef) && ((!offer.request && !offer.notAFit)
    || offer.request?.state === "offered" || (offer.request?.state === "refused" && offer.request.retry === true)));
}

/**
 * The query parameter an email about one company's answer carries (owner, 2026-12-02): the site's page shows that
 * company's card first among what waits on the site under Applicants, so its Accept is the first one in view. Its value
 * is the company's alias letter on the job ("A"), which the site's page already shows; nothing else.
 */
export const APPLICANT_FIRST_PARAM = "company";
const ALIAS_LETTER = /^[A-Z]{1,3}$/;

/** The link with the company's letter (`APPLICANT_FIRST_PARAM`), or without any when `letter` is null; its fragment kept. */
export function withApplicantFirst(url: string, letter: string | null): string {
  const at = url.indexOf("#");
  const hash = at === -1 ? "" : url.slice(at);
  const base = at === -1 ? url : url.slice(0, at);
  const q = base.indexOf("?");
  const params = new URLSearchParams(q === -1 ? "" : base.slice(q + 1));
  params.delete(APPLICANT_FIRST_PARAM);
  if (letter && ALIAS_LETTER.test(letter)) params.set(APPLICANT_FIRST_PARAM, letter);
  const query = params.toString();
  return `${q === -1 ? base : base.slice(0, q)}${query ? `?${query}` : ""}${hash}`;
}

/** The company letter a page's address asks to show first (`APPLICANT_FIRST_PARAM`), or null. */
export function applicantFirstOf(search: string): string | null {
  const letter = new URLSearchParams(search).get(APPLICANT_FIRST_PARAM);
  return letter && ALIAS_LETTER.test(letter) ? letter : null;
}
