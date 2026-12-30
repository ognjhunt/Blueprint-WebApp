/**
 * How final terms sit on an introduction record (owner, 2026-12-08; `client/src/lib/finalTerms.ts`), read without any store:
 * `inboundRequests/{job}/introductions/{company}.finalTerms = { versions: StoredVersion[] }`. Stored plainly (a company's
 * own terms are not personal; the introduction's encrypted fields stay as they are). Server only: the collection is
 * denied to every client by `firestore.rules`' default.
 */
import {
  FINAL_TERMS_SITE_STATEMENT_VERSION, finalTermsListable, finalTermsSiteStatementVersionFor, finalTermsShowsEnding,
  type FinalTermsVersionView, type SiteFinalTerms,
} from "../../client/src/lib/finalTerms";
import { sanitizeProblems, type Problem, type ReviewView } from "../../client/src/lib/deploymentRecord";
import { shiftSharingOf, shiftsOf } from "./deploymentShifts";
import { reviewViewFor } from "./deploymentReviews";
import { storedVersionsOf, type StoredFinalTermsVersion } from "./introductionRecord";

type Data = Record<string, any>;

export { currentRunOf, currentStopOf, deploymentMarksOf, storedVersionsOf } from "./introductionRecord";
export type { StoredFinalTermsVersion } from "./introductionRecord";

/** A version as a page reads it: no statement versions, no reasons. */
export const viewOfVersion = (version: StoredFinalTermsVersion): FinalTermsVersionView => ({ n: version.n, terms: version.terms,
  sentAtIso: version.sentAtIso, status: version.status, ...(version.changeAsk ? { changeAsk: version.changeAsk } : {}),
  ...(version.agreedAtIso ? { agreedAtIso: version.agreedAtIso } : {}),
  ...(version.declinedAtIso ? { declinedAtIso: version.declinedAtIso } : {}) });

/**
 * "Stopped" asks how it ended: the latest version agreed was agreed by both sides under the `.2` or `.3` statements. False with no
 * agreed terms, and under `.1`.
 */
export function agreementShowsEnding(intro: Data | null | undefined): boolean {
  const agreed = [...storedVersionsOf(intro)].reverse().find(version => version.status === "agreed");
  return Boolean(agreed && finalTermsShowsEnding(agreed.companyStatementVersion, agreed.siteStatementVersion));
}

/** The problems reported on a deployment, oldest first, once terms are agreed (`[]` when none); undefined before. */
export function problemsShownOf(intro: Data | null | undefined): Problem[] | undefined {
  return storedVersionsOf(intro).some(version => version.status === "agreed") ? sanitizeProblems(intro?.problems) : undefined;
}

/** The end questions as one side's page reads them, once terms are agreed (never the `again` answer); undefined before. */
export function reviewShownOf(intro: Data | null | undefined, side: "site" | "company", nowMs: number): ReviewView | undefined {
  return intro && storedVersionsOf(intro).some(version => version.status === "agreed") ? reviewViewFor(intro, side, nowMs) : undefined;
}

/**
 * The versions the site's entry for this company carries, or undefined when none. `statementVersion` is always the site's
 * `.1`, the id a page loaded before this release echoes under the `.1` words it shows; `statementVersionNow` is the one the
 * page shows and records: `statementVersionNow` when given, else the one that pairs with the open version's company statement.
 */
export function siteFinalTermsOf(intro: Data | null | undefined, statementVersionNow?: string, nowMs = Date.now(), job?: Data): SiteFinalTerms | undefined {
  const stored = storedVersionsOf(intro);
  const versions = stored.filter(version => version.status !== "withdrawn").map(viewOfVersion);
  const problems = problemsShownOf(intro);
  const review = reviewShownOf(intro, "site", nowMs);
  const shiftSharing = shiftSharingOf(intro, nowMs, job);
  const open = [...stored].reverse().find(version => version.status === "open");
  return versions.length ? { versions, statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION,
    statementVersionNow: statementVersionNow ?? finalTermsSiteStatementVersionFor(open?.companyStatementVersion),
    ...(shiftSharing ? { shiftSharing, ...(shiftSharing.site && shiftSharing.company ? { shifts: shiftsOf(intro, nowMs, job) } : {}) } : {}),
    showsEnding: agreementShowsEnding(intro), ...(problems ? { problems } : {}), ...(review ? { review } : {}) } : undefined;
}


/** Whether the stored agreement record may be listed or counted: both sides' words say so, and it is no test. */
export const agreementListable = (agreement: Data): boolean => agreement.test !== true
  && finalTermsListable(agreement.companyStatementVersion, agreement.siteStatementVersion);
