/**
 * Private to the job and company. These are changes of decision or how it was made, not revisions of the
 * company's words. The current answer and its first-answer and first-application dates still stand on their own.
 */
import { isCompanyResponseState, type CompanyResponseState } from "../../client/src/lib/companyResponses";
import { isJobBriefLessonReason, type JobBriefLessonReason } from "../../client/src/lib/jobBriefLessons";

export const COMPANY_DECISION_LIMIT = 24;
/** Send my offer, Confirm a site's request, or the company's standing agreement to confirm automatically. */
export type OfferDecisionSource = "sent" | "asked" | "auto";
export interface CompanyDecision {
  state: CompanyResponseState;
  /** A form answer, an offer action or a snapshot from before the source was recorded. */
  source: "company" | OfferDecisionSource | "legacy";
  atIso: string;
}
type Row = Record<string, unknown> | null | undefined;
const instant = (value: unknown): value is string => typeof value === "string"
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(value) && Number.isFinite(Date.parse(value));

function decisionOf(item: Row): CompanyDecision | null {
  if (!item || typeof item !== "object") return null;
  const { state, source, atIso } = item;
  if (!isCompanyResponseState(state) || !instant(atIso)) return null;
  return source === "company" || source === "legacy"
    || (state === "interested" && (source === "sent" || source === "asked" || source === "auto"))
    ? { state, source, atIso } : null;
}

/** Project only known codes and UTC instants, including when carrying a prior history into a replacement answer. */
export function companyDecisionHistoryOf(answer: Row): CompanyDecision[] {
  const history: CompanyDecision[] = [];
  if (Array.isArray(answer?.decisionHistory)) {
    for (const item of answer.decisionHistory.slice(-COMPANY_DECISION_LIMIT)) {
      const decision = decisionOf(item);
      if (decision) history.push(decision);
    }
  }
  // A legacy row is evidence of its state at the last write, not of when or how it first reached it.
  if (!history.length && isCompanyResponseState(answer?.state) && instant(answer?.updatedAtIso))
    history.push({ state: answer.state, source: "legacy", atIso: answer.updatedAtIso });
  return history;
}

/** One transition per change, even if the form is retried or the company edits its note. */
export function nextCompanyDecision(prior: Row, { state, source, atIso }: CompanyDecision) {
  const history = companyDecisionHistoryOf(prior);
  const last = history.at(-1);
  const decision = decisionOf({ state, source, atIso });
  if (!decision || (last?.state === state && last.source === source)) return { decisionHistory: history, changed: false };
  history.push(decision);
  return { decisionHistory: history.slice(-COMPANY_DECISION_LIMIT), changed: true };
}

/**
 * The screened reasons already counted on this pair's jobBriefLessonRuns record. They are model inferences
 * across all of its declines, not necessarily about the latest answer. Never take a question topic or raw note.
 */
export function companyBlockersOf(run: Row): JobBriefLessonReason[] {
  const reasons = new Set<JobBriefLessonReason>();
  if (Array.isArray(run?.counted)) for (const key of run.counted) {
    if (typeof key !== "string" || !key.startsWith("r:")) continue;
    const reason = key.slice(2);
    if (isJobBriefLessonReason(reason)) reasons.add(reason);
  }
  return [...reasons];
}
