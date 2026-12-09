/**
 * How final terms sit on an introduction record (owner, 2026-12-08; `client/src/lib/finalTerms.ts`), read without any store:
 * `inboundRequests/{job}/introductions/{company}.finalTerms = { versions: StoredVersion[] }`. Stored plainly (a company's
 * own terms are not personal; the introduction's encrypted fields stay as they are). Server only: the collection is
 * denied to every client by `firestore.rules`' default.
 */
import {
  FINAL_TERMS_MAX_VERSIONS, FINAL_TERMS_SITE_STATEMENT_VERSION, FINAL_TERMS_STATUSES, finalTermsListable, finalTermsSiteStatementVersionFor, finalTermsShowsEnding, isDeploymentMarkState, sanitizeFinalTerms,
  type DeploymentMark, type FinalTermsStatus, type FinalTermsVersionView, type SiteFinalTerms,
} from "../../client/src/lib/finalTerms";
import { isNotGoingAheadReason, type NotGoingAheadReason } from "../../client/src/lib/jobOutcomeStates";
import { sanitizeProblems, type Problem, type ReviewView } from "../../client/src/lib/deploymentRecord";
import { reviewViewFor } from "./deploymentReviews";
import { outcomesOf } from "./jobOutcomeGate";

type Data = Record<string, any>;

export interface StoredFinalTermsVersion extends FinalTermsVersionView {
  companyStatementVersion: string;
  siteStatementVersion?: string;
  declinedReason?: NotGoingAheadReason;
}

const instant = (value: unknown): string | null => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

/** The versions on an introduction record that are well formed, oldest first. A malformed one is skipped, never shown. */
export function storedVersionsOf(intro: Data | null | undefined): StoredFinalTermsVersion[] {
  const list = intro?.finalTerms && Array.isArray(intro.finalTerms.versions) ? intro.finalTerms.versions as unknown[] : [];
  const out: StoredFinalTermsVersion[] = [];
  for (const item of list.slice(0, FINAL_TERMS_MAX_VERSIONS)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Data;
    const terms = sanitizeFinalTerms(raw.terms), sentAtIso = instant(raw.sentAtIso);
    if (!terms || !sentAtIso || !Number.isInteger(raw.n) || !(FINAL_TERMS_STATUSES as readonly string[]).includes(raw.status)
      || typeof raw.companyStatementVersion !== "string") continue;
    const ask = raw.changeAsk && typeof raw.changeAsk === "object" && typeof raw.changeAsk.note === "string" && instant(raw.changeAsk.atIso)
      ? { note: raw.changeAsk.note, atIso: raw.changeAsk.atIso as string } : null;
    out.push({ n: raw.n, terms, sentAtIso, status: raw.status as FinalTermsStatus, companyStatementVersion: raw.companyStatementVersion,
      ...(ask ? { changeAsk: ask } : {}), ...(instant(raw.agreedAtIso) ? { agreedAtIso: raw.agreedAtIso } : {}),
      ...(instant(raw.declinedAtIso) ? { declinedAtIso: raw.declinedAtIso } : {}),
      ...(typeof raw.siteStatementVersion === "string" ? { siteStatementVersion: raw.siteStatementVersion } : {}),
      ...(isNotGoingAheadReason(raw.declinedReason) ? { declinedReason: raw.declinedReason } : {}) });
  }
  return out.sort((a, b) => a.n - b.n);
}

/** A version as a page reads it: no statement versions, no reasons. */
export const viewOfVersion = (version: StoredFinalTermsVersion): FinalTermsVersionView => ({ n: version.n, terms: version.terms,
  sentAtIso: version.sentAtIso, status: version.status, ...(version.changeAsk ? { changeAsk: version.changeAsk } : {}),
  ...(version.agreedAtIso ? { agreedAtIso: version.agreedAtIso } : {}),
  ...(version.declinedAtIso ? { declinedAtIso: version.declinedAtIso } : {}) });

/**
 * "Stopped" asks how it ended: the latest version agreed was agreed by both sides under the `.2` statements. False with no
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
export function siteFinalTermsOf(intro: Data | null | undefined, statementVersionNow?: string, nowMs = Date.now()): SiteFinalTerms | undefined {
  const stored = storedVersionsOf(intro);
  const versions = stored.filter(version => version.status !== "withdrawn").map(viewOfVersion);
  const problems = problemsShownOf(intro);
  const review = reviewShownOf(intro, "site", nowMs);
  const open = [...stored].reverse().find(version => version.status === "open");
  return versions.length ? { versions, statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION,
    statementVersionNow: statementVersionNow ?? finalTermsSiteStatementVersionFor(open?.companyStatementVersion),
    showsEnding: agreementShowsEnding(intro), ...(problems ? { problems } : {}), ...(review ? { review } : {}) } : undefined;
}

/** Both sides' marks of a running deployment, oldest first, from the introduction's outcome answers, each with its ending. */
export function deploymentMarksOf(intro: Data | null | undefined): DeploymentMark[] {
  return outcomesOf(intro as never).filter(record => isDeploymentMarkState(record.state))
    .map(record => ({ by: record.by, state: record.state as DeploymentMark["state"], atIso: record.atIso,
      ...(record.ending ? { ending: record.ending } : {}), ...(record.stoppedReason ? { stoppedReason: record.stoppedReason } : {}) }))
    .sort((a, b) => Date.parse(a.atIso) - Date.parse(b.atIso));
}

/**
 * "The current stop": the marks after the last mark, of either side, that is not "Stopped" (oldest first, as
 * `deploymentMarksOf` gives them). Empty while the latest mark is not "Stopped"; a stop before a resume is never in it.
 */
export function currentStopOf(marks: readonly DeploymentMark[]): DeploymentMark[] {
  let at = marks.length;
  while (at > 0 && marks[at - 1].state === "robot_stopped") at -= 1;
  return marks.slice(at);
}

/** The current run: the marks before the current stop and after the "Stopped" mark before them (the marks since the last resume). */
export function currentRunOf(marks: readonly DeploymentMark[]): DeploymentMark[] {
  const end = marks.length - currentStopOf(marks).length;
  let at = end;
  while (at > 0 && marks[at - 1].state !== "robot_stopped") at -= 1;
  return marks.slice(at, end);
}

/** Whether the stored agreement record may be listed or counted: both sides' words say so, and it is no test. */
export const agreementListable = (agreement: Data): boolean => agreement.test !== true
  && finalTermsListable(agreement.companyStatementVersion, agreement.siteStatementVersion);
