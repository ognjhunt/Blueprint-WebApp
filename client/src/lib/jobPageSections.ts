import type { SiteCompanyActivity } from "@/lib/companyResponses";
import type { SitePilotOffers } from "@/lib/pilotOffers";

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
export type JobPageSection = typeof SITE_RESPONSES_SECTION | typeof SITE_OFFERS_SECTION | typeof COMPANY_RESPONSE_SECTION;

/** The link with the section's fragment, in place of any fragment it had. */
export function toSection(url: string, section: JobPageSection): string {
  const at = url.indexOf("#");
  return `${at === -1 ? url : url.slice(0, at)}#${section}`;
}

/**
 * One entry under Applicants waits on the site: an application it can accept (`canIntroduce`, not yet asked; a company
 * that sent its offer applied too), or a company's question with no reply sent. Inside Applicants these come first, above
 * the stepper, the comparison table and the companies already met (owner, 2026-11-30; friction audit S2-6).
 */
export function entryWaitsOnSite(entry: SiteCompanyActivity["entries"][number]): boolean {
  return entry.kind === "answered" && !entry.company && (
    (entry.canIntroduce === true && entry.introductionPending !== true)
    || Boolean(entry.question && !entry.question.answer && entry.question.answerPending !== true && entry.question.answerLimit !== true));
}

/** Something under Applicants waits on the site (`entryWaitsOnSite`). */
export function responsesToActOn(activity: SiteCompanyActivity | null | undefined): boolean {
  return Boolean(activity?.entries?.some(entryWaitsOnSite));
}

/**
 * An offer that fits has a press for the site: "Request this deployment" on an offer it has not asked for (unless its
 * company said Not a fit, S2-5), or "Accept this offer" on one a company sent (or on one whose introduction may be made
 * again). The same buttons `PilotOffers` shows; none while the job waits for its listing.
 */
export function offersToActOn(pilot: SitePilotOffers | null | undefined): boolean {
  if (!pilot || pilot.waitingForListing) return false;
  return pilot.offers.some(offer => (!offer.request && !offer.notAFit) || offer.request?.state === "offered"
    || (offer.request?.state === "refused" && offer.request.retry === true));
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
