/**
 * The pure readings of an introduction record that the outcome questions (`jobOutcomeGate.ts`), the final terms
 * (`finalTermsRecord.ts`) and the end questions (`deploymentReviews.ts`) share: its outcome answers, its final-terms
 * versions and the deployment marks. A leaf: it imports none of those three, so they import it and each other without a
 * static import cycle. Each name is re-exported from the module that held it before.
 */
import {
  FINAL_TERMS_MAX_VERSIONS, FINAL_TERMS_STATUSES, declinedAChange, isDeploymentMarkState, sanitizeFinalTerms,
  type DeploymentMark, type FinalTermsStatus, type FinalTermsVersionView,
} from "../../client/src/lib/finalTerms";
import { isNotGoingAheadReason, isOutcomeState, type NotGoingAheadReason, type OutcomeState } from "../../client/src/lib/jobOutcomeStates";
import { isStoppedEarlyReason, isStoppedEnding, type StoppedEarlyReason, type StoppedEnding } from "../../client/src/lib/deploymentRecord";
import type { OutcomeSide } from "./jobOutcomeToken";

type Data = Record<string, any>;

export const INTRODUCTIONS_SUBCOLLECTION = "introductions";

/**
 * One recorded answer. `reason` only on "Not going ahead", and only when the side chose one (`NOT_GOING_AHEAD_REASONS`).
 * `ending` only on "Robot stopped" under `.2` final terms, and `stoppedReason` only with the ending "early"
 * (`deploymentRecord.ts`).
 */
export interface OutcomeRecord { by: OutcomeSide; state: OutcomeState; atIso: string; reason?: NotGoingAheadReason;
  ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }

/** The fields of an introduction (E6) this module reads. */
export interface IntroductionLike {
  requestedAtIso?: unknown;
  siteShared?: unknown;
  companyShared?: unknown;
  outcomes?: unknown;
  /** Set when the introduction was cancelled at dispatch (G3): neither side is asked anything about it. */
  cancelledAtIso?: unknown;
  /** Final terms (`finalTermsRecord.ts`): once a version is agreed, no calendar question is asked. */
  finalTerms?: unknown;
}

/**
 * The recorded answers that are well formed, in the order they were recorded, read beside the final-terms versions:
 * a "Not going ahead" stored for a no to changed terms is not one (the version agreed stands), and the site's agreement
 * stored after a no with an earlier agreement's date is read at the date the later version was agreed.
 */
export function outcomesOf(introduction: IntroductionLike | null | undefined): OutcomeRecord[] {
  const list = Array.isArray(introduction?.outcomes) ? introduction!.outcomes as unknown[] : [];
  const records = list.filter((item): item is OutcomeRecord & { source?: unknown } => Boolean(item) && typeof item === "object"
    && ((item as OutcomeRecord).by === "site" || (item as OutcomeRecord).by === "company")
    && isOutcomeState((item as OutcomeRecord).state) && typeof (item as OutcomeRecord).atIso === "string");
  const versions = records.some(item => item.by === "site" && item.state === "not_going_ahead")
    ? storedVersionsOf(introduction as Data) : [];
  const changesDeclined = new Set(versions.filter(version => declinedAChange(versions, version)).map(version => version.declinedAtIso));
  const agreedAt = versions.flatMap(version => version.status === "agreed" && version.agreedAtIso ? [version.agreedAtIso] : []).sort();
  let saidNo = "";
  return records.flatMap(item => {
    let atIso = item.atIso;
    if (item.by === "site" && item.state === "not_going_ahead") {
      if (atIso > saidNo) saidNo = atIso;
      if (item.source === "page" && changesDeclined.has(atIso)) return [];
    } else if (item.by === "site" && item.state === "pilot_agreed" && atIso < saidNo) {
      atIso = agreedAt.find(agreed => agreed > saidNo) ?? atIso;
    }
    // Only these fields: the stored link digest (one record per link) is never read back out.
    return [{ by: item.by, state: item.state, atIso,
      ...(item.state === "not_going_ahead" && isNotGoingAheadReason(item.reason) ? { reason: item.reason } : {}),
      ...stoppedFieldsOf(item) }];
  });
}

/** How a stopped deployment ended, as a record keeps it: only on "Robot stopped", and a reason only after "early". */
export function stoppedFieldsOf(item: { state: OutcomeState; ending?: unknown; stoppedReason?: unknown }):
  { ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason } {
  if (item.state !== "robot_stopped" || !isStoppedEnding(item.ending)) return {};
  return { ending: item.ending, ...(item.ending === "early" && isStoppedEarlyReason(item.stoppedReason) ? { stoppedReason: item.stoppedReason } : {}) };
}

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

/**
 * A "Not going ahead" is superseded once the same side committed to agreed terms strictly after it: the company by sending
 * the version, the site by agreeing it. The stored answer stays (it is still counted as given); it just ends nothing.
 */
export function noSuperseded(intro: Data | null | undefined, side: OutcomeSide, saidNoAtIso: string): boolean {
  return storedVersionsOf(intro).some(version => version.status === "agreed"
    && Date.parse(String(side === "company" ? version.sentAtIso : version.agreedAtIso)) > Date.parse(saidNoAtIso));
}

/** Whether this side's "Not going ahead" still stands, so its marks are closed. */
export function saidNoSinceAgreeing(intro: Data | null | undefined, side: OutcomeSide): boolean {
  return outcomesOf(intro as never).some(record => record.by === side && record.state === "not_going_ahead"
    && !noSuperseded(intro, side, record.atIso));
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
