/**
 * Final terms after two sides meet (owner, 2026-12-08; words and shapes in `client/src/lib/finalTerms.ts`).
 *
 * - The company sends (`sendFinalTerms`), sends again (a new version replaces the open one; an agreed version stays on
 *   record and a new one needs agreeing again) or withdraws open terms (`withdrawFinalTerms`). Needs only an introduction
 *   on the job that was not cancelled: no gate on a visit.
 * - The site answers on its job page (`answerFinalTerms`), under the same owner-link authorization as the marks it already
 *   presses after a meeting (`markIntroductionProgress`): "Agree to these terms" (records the site statement version and
 *   the date, the introduction's "Deployment agreed" mark and the site's outcome answer, through `siteProgressMark`),
 *   "Ask for a change" (a note) or "Not going ahead" (the site's outcome answer, with a reason from the existing list).
 * - Once agreed, either side marks "Robots on site", "Doing the job" or "Stopped" with a date (`markDeployment`), recorded as
 *   that side's outcome answer in the existing states, and either side may report a problem (`deploymentProblems.ts`); both
 *   pass the same check (`agreedDeploymentIn`).
 * - An agreement is also kept as `deploymentAgreements/{job}_{company}` (server only): the kind of job, length, robots,
 *   the month, both statement versions and the proven poster's keys, so a company's public page and a site's count can be
 *   read with one query each, never anything of the site's words (`deploymentHistoryOf`, `siteAgreedCount`).
 *
 * No money moves through Fullshift: no payment record is written, no figure is emailed, no price is Fullshift's.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import {
  FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_MAX_VERSIONS, finalTermsWeeks, isDeploymentMarkState,
  finalTermsShowsEnding, isFinalTermsCompanyStatementVersion, isFinalTermsSiteStatementVersion, isoDateMs, sanitizeFinalTerms, type CompanyFinalTerms,
  type DeploymentHistory, type DeploymentHistoryItem, type DeploymentMark, type DeploymentStatus, type DeploymentsAgreed, type DeploymentMarkState, type FinalTerms,
} from "../../client/src/lib/finalTerms";
import { NOT_GOING_AHEAD_REASON_LABELS, isNotGoingAheadReason, type NotGoingAheadReason } from "../../client/src/lib/jobOutcomeStates";
import type { FleetRobot, OfferJobType } from "../../client/src/lib/pilotOffers";
import { INTRODUCTIONS_SUBCOLLECTION as INTRODUCTIONS_COLLECTION, stoppedFieldsOf } from "./jobOutcomeGate";
import { aliasLetterOf, siteProgressMark } from "./jobIntroductions";
import {
  agreementListable, agreementShowsEnding, currentRunOf, currentStopOf, deploymentMarksOf, problemsShownOf, reviewShownOf, storedVersionsOf, viewOfVersion,
  type StoredFinalTermsVersion,
} from "./finalTermsRecord";
import { sharedReadByKey } from "./sharedRead";
import {
  MIN_ANSWERS_SHOWN, agreedEndMs, recordedLine, reviewRevealed, reviewRevealedAtMs, sanitizeDeploymentReviews, stoppedReading, type StoppedEarlyReason,
  type StoppedEnding, type StoppedRecord,
} from "../../client/src/lib/deploymentRecord";
import type { CompanyRecord } from "../../client/src/lib/companyProfiles";
import { earlierDue, OUTCOME_QUESTIONS_DUE_FIELD } from "./dueSweep";
import { shiftSharingOf, shiftsOf } from "./deploymentShifts";
import { latestOutcome } from "./jobOutcomes";
import { publishedOffersOf } from "./companyOffers";
import { emailAddressBlocked } from "./email-suppression";

type Data = Record<string, any>;
type Tx = FirebaseFirestore.Transaction;

export const DEPLOYMENT_AGREEMENTS_COLLECTION = "deploymentAgreements";
export const FINAL_TERMS_SITE_EMAIL_KIND = "final_terms_site" as const;
export const FINAL_TERMS_COMPANY_EMAIL_KIND = "final_terms_company" as const;
export const agreementId = (requestId: string, companyId: string) => `${requestId}_${companyId}`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HISTORY_READ_LIMIT = 200;
/** The deployments one company's page lists, newest first; the count is of all. */
export const HISTORY_ITEMS_SHOWN = 50;
const NOTE_MAX = 1000;

function requireDb() {
  if (!db) throw new Error("final_terms_store_unavailable");
  return db;
}

/* ------------------------------------------------------------------------------------------------ emails */

/** To the site: the company sent its final terms (or changed them). Names the company, holds no figure. */
export function finalTermsSiteEmail(input: { company: string; jobUrl: string; changed: boolean; agreed?: boolean }):
  { subject: string; body: string } {
  const name = input.company.trim() || "A deployment company";
  return { subject: `${name} ${input.changed ? "changed its final terms" : "sent final terms"}`,
    body: `${name} ${input.changed ? "sent changed final terms" : "sent final terms"} for your job. Read them on its card on your job page, `
      + `then agree, ask for a change or ${input.agreed ? "keep the current terms" : "say you are not going ahead"}.`
      + `\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen the terms:\n${input.jobUrl}` };
}

export type SiteTermsAnswer = "agreed" | "change" | "declined";
/** To the company: what the site did with its terms. Never a figure. */
export function finalTermsCompanyEmail(input: { answer: SiteTermsAnswer; jobUrl: string; note?: string | null;
  reason?: NotGoingAheadReason | null; keptAgreed?: boolean }): { subject: string; body: string } {
  const why = input.reason ? ` Reason: ${NOT_GOING_AHEAD_REASON_LABELS[input.reason]}.` : "";
  const [subject, line] = input.answer === "agreed"
    ? ["The site agreed to your final terms", "The site agreed to your final terms. Fullshift recorded it."]
    : input.answer === "change"
      ? ["The site asked for a change to your final terms", "The site asked for a change to your final terms."
        // On the label's own line, white space collapsed, in quotes: never its own paragraph, so never a button.
        + (input.note ? `\n\nIts note: "${input.note.replace(/\s+/g, " ").trim()}"` : "")]
      : input.keptAgreed
        ? ["The site kept the terms you agreed", `The site said no to your changed terms. The terms you agreed before still stand.${why}`]
        : ["The site is not going ahead", `The site said it is not going ahead with your final terms.${why}`];
  return { subject, body: `${line}\n\nOpen the job:\n${input.jobUrl}` };
}

/** Whether an address may be emailed: usable and not suppressed (as `siteOfferNotice.ts` reads it). Read inside `tx`. */
export async function mayEmail(tx: Tx, to: string): Promise<boolean> {
  if (!EMAIL.test(to)) return false;
  const blocked = (await tx.get(requireDb().collection("email_suppressions").doc(to))).data();
  return !emailAddressBlocked(blocked);
}

export const previewOnly = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

export async function siteEmailAddress(record: Data): Promise<string> {
  const { decryptFieldValue } = await import("./field-encryption");
  return String(await decryptFieldValue(record.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();
}

export async function companyJobLink(requestId: string, companyId: string, company: Data, email: string): Promise<string> {
  const [{ jobEmailUrl }, { companyJobUrl }] = await Promise.all([import("./jobAutoSend"), import("./jobCompanies")]);
  return jobEmailUrl(companyJobUrl(requestId), requestId, { id: companyId, email,
    revision: typeof company.decidedAtIso === "string" ? company.decidedAtIso : null });
}

/* ------------------------------------------------------------------------------------------------- reads */

export const withdrawn = async (record: Data): Promise<boolean> => {
  const { projectWebsiteCaptureRights } = await import("./websiteCaptureRights");
  return projectWebsiteCaptureRights(record).consent_revoked || Boolean(record.capture_withdrawal);
};

/** The company id behind an alias letter on this job. */
async function companyIdOfAlias(record: Data, alias: string): Promise<string | undefined> {
  const { storedAliases } = await import("./jobCompanies");
  const letter = aliasLetterOf(alias);
  return letter ? Object.entries(storedAliases(record)).find(([, value]) => value === letter)?.[0] : undefined;
}

/** The company behind an alias letter on a job, read from the job's record; undefined for none. */
export async function companyIdForAlias(requestId: string, alias: string): Promise<string | undefined> {
  const record = (await requireDb().collection("inboundRequests").doc(requestId).get()).data();
  return record ? companyIdOfAlias(record, alias) : undefined;
}

/** The job's kind as offers name it, or null; never fails the press. */
async function jobKindOf(requestId: string, record: Data): Promise<OfferJobType | null> {
  try {
    const [{ loadCompanyJobAccess }, { pilotJobTypeOfRecord }] = await Promise.all([import("./teamJobAccess"), import("./pilotOffers")]);
    const { access } = await loadCompanyJobAccess(requestId, record);
    const family = (access as { details?: { taskFamily?: string } }).details?.taskFamily ?? "";
    return await pilotJobTypeOfRecord(record, family);
  } catch (error) {
    logger.warn({ error, requestId }, "The kind of a deployment's job could not be read; its record has none");
    return null;
  }
}

/* -------------------------------------------------------------------------------------- company: send, withdraw */

export type SendFinalTermsResult = { ok: true; n: number } | { ok: false; reason: "invalid" | "statement" | "not_met" | "withdrawn" | "too_many" | "unavailable" };

export async function sendFinalTerms(input: { requestId: string; companyId: string; terms: unknown; statementVersion: string },
  now: () => Date = () => new Date()): Promise<SendFinalTermsResult> {
  const store = requireDb();
  const terms = sanitizeFinalTerms(input.terms);
  if (!terms) return { ok: false, reason: "invalid" };
  if (!isFinalTermsCompanyStatementVersion(input.statementVersion)) return { ok: false, reason: "statement" };
  const jobRef = store.collection("inboundRequests").doc(input.requestId);
  const introRef = jobRef.collection(INTRODUCTIONS_COLLECTION).doc(input.companyId);
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { SITE_RESPONSES_SECTION, toSection, withApplicantFirst } = await import("../../client/src/lib/jobPageSections");
  const { storedAliases } = await import("./jobCompanies");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  return store.runTransaction(async (tx): Promise<SendFinalTermsResult> => {
    const [job, intro, companySnap] = [await tx.get(jobRef), await tx.get(introRef),
      await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId))];
    const record = job.data();
    if (!record || !intro.exists || typeof intro.data()?.cancelledAtIso === "string") return { ok: false, reason: "not_met" };
    if (await withdrawn(record)) return { ok: false, reason: "withdrawn" };
    const versions = storedVersionsOf(intro.data());
    if (versions.length >= FINAL_TERMS_MAX_VERSIONS) return { ok: false, reason: "too_many" };
    const n = (versions[versions.length - 1]?.n ?? 0) + 1;
    const replaced = versions.some(version => version.status === "open");
    const to = await siteEmailAddress(record);
    const emailOk = !previewOnly() && await mayEmail(tx, to);
    const sentAtIso = now().toISOString();
    // A new version replaces the open one; every other version stays on record.
    const kept = versions.filter(version => version.status !== "open");
    const next: StoredFinalTermsVersion = { n, terms, sentAtIso, status: "open", companyStatementVersion: input.statementVersion };
    tx.update(introRef, { finalTerms: { versions: [...kept, next] } });
    if (emailOk) {
      const company = (companySnap.data() ?? {}) as Data;
      const letter = storedAliases(record)[input.companyId] ?? null;
      const message = finalTermsSiteEmail({ company: String(company.company ?? ""), changed: replaced || kept.length > 0,
        agreed: kept.some(version => version.status === "agreed"),
        jobUrl: withApplicantFirst(toSection(captureUploadUrlFor(input.requestId, "owner", { via: "email" }), SITE_RESPONSES_SECTION), letter) });
      const key = `${FINAL_TERMS_SITE_EMAIL_KIND}:${input.requestId}:${input.companyId}:${n}`;
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key), buildOutboxEntry({ idempotencyKey: key, requestId: input.requestId,
        kind: FINAL_TERMS_SITE_EMAIL_KIND, to, subject: message.subject, body: message.body }));
    }
    return { ok: true, n };
  });
}

export type WithdrawFinalTermsResult = { ok: true } | { ok: false; reason: "none_open" | "not_met" };

export async function withdrawFinalTerms(input: { requestId: string; companyId: string }): Promise<WithdrawFinalTermsResult> {
  const store = requireDb();
  const introRef = store.collection("inboundRequests").doc(input.requestId).collection(INTRODUCTIONS_COLLECTION).doc(input.companyId);
  return store.runTransaction(async (tx): Promise<WithdrawFinalTermsResult> => {
    const intro = (await tx.get(introRef)).data();
    if (!intro || typeof intro.cancelledAtIso === "string") return { ok: false, reason: "not_met" };
    const versions = storedVersionsOf(intro);
    if (!versions.some(version => version.status === "open")) return { ok: false, reason: "none_open" };
    tx.update(introRef, { finalTerms: { versions: versions.map(version => version.status === "open" ? { ...version, status: "withdrawn" } : version) } });
    return { ok: true };
  });
}

/* ------------------------------------------------------------------------------------------ site: answer */

export type FinalTermsAnswer = { kind: "agree"; statementVersion: string }
  | { kind: "change"; note: string }
  | { kind: "decline"; reason?: NotGoingAheadReason | null };
export type AnswerFinalTermsResult = { ok: true; answer: SiteTermsAnswer; already?: true }
  | { ok: false; reason: "statement" | "invalid" | "not_met" | "withdrawn" | "not_open" };

export async function answerFinalTerms(input: { requestId: string; alias: string; n: number; answer: FinalTermsAnswer },
  now: () => Date = () => new Date()): Promise<AnswerFinalTermsResult> {
  const store = requireDb();
  const { answer } = input;
  if (answer.kind === "agree" && !isFinalTermsSiteStatementVersion(answer.statementVersion)) return { ok: false, reason: "statement" };
  if (answer.kind === "change" && (!answer.note.trim() || answer.note.trim().length > NOTE_MAX)) return { ok: false, reason: "invalid" };
  if (answer.kind === "decline" && answer.reason != null && !isNotGoingAheadReason(answer.reason)) return { ok: false, reason: "invalid" };
  const jobRef = store.collection("inboundRequests").doc(input.requestId);
  const before = (await jobRef.get()).data();
  const companyId = before ? await companyIdOfAlias(before, input.alias) : undefined;
  if (!before || !companyId) return { ok: false, reason: "not_met" };
  const { isInternalTestJob } = await import("./internalTestJob");
  // The kind of job is read before the transaction; the record below is the one the press is checked against.
  const kind = answer.kind === "agree" && !isInternalTestJob(before) ? await jobKindOf(input.requestId, before) : null;
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  const { provenPosterKeys } = await import("./sitePoster");
  const { LATEST_OUTCOME_FIELD, latestBySide } = await import("./jobOutcomes");
  const introRef = jobRef.collection(INTRODUCTIONS_COLLECTION).doc(companyId);
  const agreementRef = store.collection(DEPLOYMENT_AGREEMENTS_COLLECTION).doc(agreementId(input.requestId, companyId));
  const result = await store.runTransaction(async (tx): Promise<AnswerFinalTermsResult> => {
    const [job, introSnap, companySnap] = [await tx.get(jobRef), await tx.get(introRef),
      await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))];
    const record = job.data(), intro = introSnap.data();
    if (!record || !intro || typeof intro.cancelledAtIso === "string") return { ok: false, reason: "not_met" };
    if (await withdrawn(record)) return { ok: false, reason: "withdrawn" };
    const versions = storedVersionsOf(intro);
    const at = versions.find(version => version.n === input.n);
    if (!at) return { ok: false, reason: "not_open" };
    const wanted: SiteTermsAnswer = answer.kind === "agree" ? "agreed" : answer.kind === "change" ? "change" : "declined";
    // The same press twice records once.
    if ((wanted === "agreed" && at.status === "agreed") || (wanted === "declined" && at.status === "declined"))
      return { ok: true, answer: wanted, already: true };
    if (at.status !== "open") return { ok: false, reason: "not_open" };
    const company = (companySnap.data() ?? {}) as Data;
    const to = String(company.email ?? "").trim().toLowerCase();
    const emailOk = !previewOnly() && await mayEmail(tx, to);
    const atIso = now().toISOString();
    const keptAgreed = wanted === "declined" && versions.some(version => version.status === "agreed");
    const patch = (next: StoredFinalTermsVersion) => ({ finalTerms: { versions: versions.map(version => version.n === next.n ? next : version) } });
    let update: Data;
    if (answer.kind === "agree") {
      const { progress, outcomes } = await siteProgressMark(intro, "pilot", true, now, { atIso, alwaysAnswer: true });
      update = { ...patch({ ...at, status: "agreed", agreedAtIso: atIso, siteStatementVersion: answer.statementVersion }),
        progress: { ...progress, updatedAtIso: atIso, markedBy: "site" }, outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes!, intro.finalTerms) };
      // The end questions of `.2` terms: the sweep reads the job again by the agreed end, also after day 90 (`deploymentReviews.ts`).
      const endMs = finalTermsShowsEnding(at.companyStatementVersion, answer.statementVersion) ? agreedEndMs(at.terms) : null;
      if (endMs !== null) tx.update(jobRef, { [OUTCOME_QUESTIONS_DUE_FIELD]: earlierDue(record[OUTCOME_QUESTIONS_DUE_FIELD], endMs, Date.parse(atIso)) });
      if (!isInternalTestJob(record)) tx.set(agreementRef, { schemaVersion: 1, requestId: input.requestId, companyId, kind,
        weeks: finalTermsWeeks(at.terms), robots: at.terms.robots.count, agreedAtIso: atIso, termsVersion: at.n,
        companyStatementVersion: at.companyStatementVersion, siteStatementVersion: answer.statementVersion,
        posterKeys: provenPosterKeys(record), test: false });
    } else if (answer.kind === "change") {
      update = patch({ ...at, changeAsk: { note: answer.note.trim(), atIso } });
    } else {
      const reason = answer.reason ?? null;
      update = patch({ ...at, status: "declined", declinedAtIso: atIso, ...(reason ? { declinedReason: reason } : {}) });
      // With a version agreed, this says no to the change only: the deployment agreed goes on, and nothing is recorded
      // about the introduction as a whole.
      if (!keptAgreed) {
        const outcomes = [...(Array.isArray(intro.outcomes) ? intro.outcomes : []),
          { by: "site", state: "not_going_ahead", atIso, ...(reason ? { reason } : {}), source: "page" }];
        update = { ...update, outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, update.finalTerms) };
      }
    }
    tx.update(introRef, update);
    if (emailOk) {
      const message = finalTermsCompanyEmail({ answer: wanted, jobUrl: await companyJobLink(input.requestId, companyId, company, to),
        note: answer.kind === "change" ? answer.note.trim() : null, reason: answer.kind === "decline" ? answer.reason ?? null : null, keptAgreed });
      // A second change asked on the same version is its own email, by the time it was asked.
      const key = `${FINAL_TERMS_COMPANY_EMAIL_KIND}:${input.requestId}:${companyId}:${at.n}:${wanted}:${wanted === "change" ? Date.parse(atIso) : 0}`;
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key), buildOutboxEntry({ idempotencyKey: key, requestId: input.requestId,
        kind: FINAL_TERMS_COMPANY_EMAIL_KIND, to, subject: message.subject, body: message.body }));
    }
    return { ok: true, answer: wanted };
  });
  agreedCounts.forget(companyId);
  return result;
}

/* ------------------------------------------------------------------------------------------------ marks */

export type MarkDeploymentResult = { ok: true; atIso: string } | { ok: false; reason: "invalid" | "not_agreed" | "not_met" | "withdrawn" | "closed" };

/** A date as the mark's time: today's moment, or midday UTC of an earlier day (later if need be); never a later day. */
export function markTime(date: string | undefined, now: Date, recorded: readonly DeploymentMark[] = []): string | null {
  if (!date) return now.toISOString();
  const ms = isoDateMs(date);
  if (ms === null) return null;
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  if (ms > today + 86_400_000) return null;
  if (ms >= today) return now.toISOString();
  // A day has no time of its own: this mark stands after every mark already recorded for that day.
  const after = recorded.map(mark => Date.parse(mark.atIso) + 1).filter(at => new Date(at).toISOString().startsWith(date));
  return new Date(Math.max(Date.parse(`${date}T12:00:00.000Z`), ...after)).toISOString();
}

export type AgreedDeploymentRefusal = "not_met" | "withdrawn" | "not_agreed";
export type AgreedDeployment = { ok: true; job: Data; intro: Data; introRef: FirebaseFirestore.DocumentReference; jobWithdrawn: boolean }
  | { ok: false; reason: AgreedDeploymentRefusal };

/**
 * Whether one side may press on a running deployment (a mark, a problem), read inside `tx`: the meeting stands (`not_met`
 * otherwise), the site's press is refused after it withdrew its job while the company's is not, as the outcome answers are
 * (`withdrawn`), and terms were agreed on the introduction under any statement version (`not_agreed`). `jobWithdrawn` says
 * whether the job is withdrawn, whichever side pressed.
 */
export async function agreedDeploymentIn(tx: Tx, input: { requestId: string; companyId: string; side: "site" | "company" }): Promise<AgreedDeployment> {
  const jobRef = requireDb().collection("inboundRequests").doc(input.requestId);
  const introRef = jobRef.collection(INTRODUCTIONS_COLLECTION).doc(input.companyId);
  const [job, intro] = [(await tx.get(jobRef)).data(), (await tx.get(introRef)).data()];
  if (!job || !intro || typeof intro.cancelledAtIso === "string") return { ok: false, reason: "not_met" };
  const jobWithdrawn = await withdrawn(job);
  if (input.side === "site" && jobWithdrawn) return { ok: false, reason: "withdrawn" };
  if (!storedVersionsOf(intro).some(version => version.status === "agreed")) return { ok: false, reason: "not_agreed" };
  return { ok: true, job, intro, introRef, jobWithdrawn };
}

/**
 * One side's mark. With "Stopped", how it ended (`ending`, and after "early" a `stoppedReason`) is kept on the outcome
 * record only where both sides agreed the terms under the `.2` statements (`agreementShowsEnding`); otherwise, and on any
 * other mark, both are dropped and the mark is recorded as before.
 */
export async function markDeployment(input: { requestId: string; companyId: string; side: "site" | "company"; state: DeploymentMarkState;
  date?: string; ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }, now: () => Date = () => new Date()): Promise<MarkDeploymentResult> {
  const store = requireDb();
  if (!isDeploymentMarkState(input.state)) return { ok: false, reason: "invalid" };
  const pressed = now();
  if (!markTime(input.date, pressed)) return { ok: false, reason: "invalid" };
  const { LATEST_OUTCOME_FIELD, latestBySide } = await import("./jobOutcomes");
  let asksOtherSide = false;
  const result = await store.runTransaction(async (tx): Promise<MarkDeploymentResult> => {
    const deployment = await agreedDeploymentIn(tx, input);
    if (!deployment.ok) return deployment;
    const { intro, introRef } = deployment;
    if (latestOutcome(intro)[input.side]?.state === "not_going_ahead") return { ok: false, reason: "closed" };
    const atIso = markTime(input.date, pressed, deploymentMarksOf(intro))!;
    const showsEnding = agreementShowsEnding(intro);
    const ended = showsEnding ? stoppedFieldsOf({ state: input.state, ending: input.ending, stoppedReason: input.stoppedReason }) : {};
    const outcomes = [...(Array.isArray(intro.outcomes) ? intro.outcomes : []), { by: input.side, state: input.state, atIso, ...ended, source: "page" }];
    const update: Data = { outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, intro.finalTerms) };
    // "Doing the job" after a stop closes the end questions (`currentStopOf`): a side asked and not answered is asked again
    // at the next stop or at the agreed end, so the sweep reads the job again by then. A side that answered keeps its answer.
    if (input.state === "robot_working" && currentStopOf(deploymentMarksOf(intro)).length
      && !currentStopOf(deploymentMarksOf({ outcomes })).length) {
      const asked = intro.reviewAskedAtIso && typeof intro.reviewAskedAtIso === "object" ? intro.reviewAskedAtIso as Data : {};
      const answered = sanitizeDeploymentReviews(intro.deploymentReviews);
      const kept = Object.fromEntries(Object.entries(asked).filter(([side]) => answered[side as "site" | "company"]));
      if (Object.keys(kept).length !== Object.keys(asked).length) {
        // The whole map is written (an update replaces it), or the field is removed when no ask is kept.
        update.reviewAskedAtIso = Object.keys(kept).length ? kept : admin.firestore.FieldValue.delete();
        const { agreedEndOf } = await import("./deploymentReviews");
        const endMs = agreedEndOf(intro);
        if (endMs !== null) tx.update(store.collection("inboundRequests").doc(input.requestId),
          { [OUTCOME_QUESTIONS_DUE_FIELD]: earlierDue(deployment.job[OUTCOME_QUESTIONS_DUE_FIELD], endMs, now().getTime()) });
      }
    }
    tx.update(introRef, update);
    asksOtherSide = showsEnding && input.state === "robot_stopped";
    return { ok: true, atIso };
  });
  // "Stopped" under `.2` terms opens the end questions: the other side is asked at once, once (`deploymentReviews.ts`).
  if (result.ok && asksOtherSide) {
    try {
      const { askForReview } = await import("./deploymentReviews");
      await askForReview({ requestId: input.requestId, companyId: input.companyId, side: input.side === "site" ? "company" : "site" }, now);
    } catch (error) {
      logger.warn({ error, requestId: input.requestId }, "Could not ask the other side how the deployment went; the sweep asks at the agreed end");
    }
  }
  return result;
}

/* ------------------------------------------------------------------------------------- the company's page */

/** The company's own published fleet (the first offer that lists robots), to pick robots from on the form. */
export function ownFleetOf(stored: Data | undefined): FleetRobot[] {
  for (const offer of publishedOffersOf(stored)) if (offer.body.terms.fleet?.length) return offer.body.terms.fleet;
  return [];
}

/** What the company's job page adds when this company met the site on the job; undefined before. */
export async function companyFinalTermsFor(requestId: string, companyId: string, nowMs = Date.now()): Promise<{ finalTerms?: CompanyFinalTerms; siteAgreed?: number }> {
  const store = requireDb();
  const jobRef = store.collection("inboundRequests").doc(requestId);
  const [{ ROBOT_TEAM_ACCESS_COLLECTION }, { companyStatementsOf }] = await Promise.all([import("./robotTeamEarlyAccess"), import("./companyStatements")]);
  const [intro, job, offers, company] = await Promise.all([jobRef.collection(INTRODUCTIONS_COLLECTION).doc(companyId).get().then(s => s.data()),
    jobRef.get().then(s => s.data()), store.collection("pilotOffers").doc(companyId).get().then(s => s.data()),
    store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(s => s.data())]);
  if (!intro || typeof intro.cancelledAtIso === "string" || !job) return {};
  const versions = storedVersionsOf(intro).map(viewOfVersion);
  const siteAgreed = await siteAgreedCount(job).catch(() => 0);
  const problems = problemsShownOf(intro);
  const review = reviewShownOf(intro, "company", nowMs);
  const shiftSharing = shiftSharingOf(intro, nowMs, job);
  // The company's own "If a robot stops" statement, for its form to start from (spec 2026-12-09; `companyStatements.ts`).
  const ifItStopsDefault = companyStatementsOf(company, nowMs).ifItStops;
  return { finalTerms: { versions, ownFleet: ownFleetOf(offers), statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION,
    // `statementVersion` stays at `.1` for a page loaded before this release, which shows the `.1` words and echoes it.
    statementVersionNow: FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION,
    ...(shiftSharing ? { shiftSharing, ...(shiftSharing.site && shiftSharing.company ? { shifts: shiftsOf(intro, nowMs, job) } : {}) } : {}),
    marks: deploymentMarksOf(intro), showsEnding: agreementShowsEnding(intro), ...(problems ? { problems } : {}), ...(review ? { review } : {}),
    ...(ifItStopsDefault ? { ifItStopsDefault } : {}) },
    ...(siteAgreed > 0 ? { siteAgreed } : {}) };
}

/* ----------------------------------------------------------------------------------- deployment history */

async function listableAgreements(query: FirebaseFirestore.Query): Promise<Array<{ id: string; data: Data }>> {
  const snap = await query.limit(HISTORY_READ_LIMIT).get();
  return snap.docs.map(doc => ({ id: doc.id, data: doc.data() as Data })).filter(row => agreementListable(row.data));
}

/**
 * One deployment's status (spec 2026-12-09, "Marks") and, under a stopped one, each side's recorded line. `when`: the agreed
 * end and the time of the read, so "Finished as agreed" is read only once that end has passed (`stoppedReading`).
 */
export function deploymentStatusOf(agreement: Data, marks: readonly DeploymentMark[],
  when?: { endMs: number | null; nowMs: number }): { status: DeploymentStatus; recorded: string[] } {
  // The current mark is the latest of either side's, as the history's latest mark: a later "Doing the job" wins over a stop.
  const current = marks[marks.length - 1];
  if (!current) return { status: "agreed", recorded: [] };
  if (current.state === "robot_on_site") return { status: "robots_on_site", recorded: [] };
  if (current.state === "robot_working") return { status: "doing_the_job", recorded: [] };
  // How it ended and each side's reason only where both sides pressed under the `.2` statements.
  if (!finalTermsShowsEnding(agreement.companyStatementVersion, agreement.siteStatementVersion)) return { status: "stopped", recorded: [] };
  // Each side's latest "Stopped" mark of the current stop only: a reason recorded at a stop before a resume is not read.
  const stop = currentStopOf(marks);
  const latestStop = (side: "site" | "company"): StoppedRecord | null => {
    const mark = stop.filter(item => item.by === side).pop();
    return mark ? { ...(mark.ending ? { ending: mark.ending } : {}), ...(mark.stoppedReason ? { stoppedReason: mark.stoppedReason } : {}) } : null;
  };
  const site = latestStop("site"), company = latestStop("company");
  const reading = stoppedReading(site, company, when);
  return { status: reading, recorded: [recordedLine("site", site, reading), recordedLine("company", company, reading)]
    .filter((line): line is string => line !== null) };
}

/** The agreed end of the latest version agreed on the introduction, or null (`agreedEndMs`). */
function agreedEndOfIntro(intro: Data): number | null {
  const agreed = [...storedVersionsOf(intro)].reverse().find(version => version.status === "agreed");
  return agreed ? agreedEndMs(agreed.terms) : null;
}

const DAY_MS = 86_400_000;
/**
 * "Working past 90 days": at least this long since the later of the agreement and the first "Doing the job" mark of the
 * current run (`currentRunOf`), while "Doing the job" is the current mark.
 */
const WORKING_PAST_MS = 90 * DAY_MS;
/** The typical days to working is shown only once this many deployments have it. */
const TYPICAL_DAYS_MIN = 3;

/** What a company's record counts from its deployments (`companyRecordOf` in `companyProfiles.ts` adds the meetings and visits). */
export type DeploymentCounts = Omit<CompanyRecord, "meetings" | "visits">;

/**
 * A company's deployments agreed on Fullshift, for its public page: only those agreed under both listing statements, never
 * a test one or one whose meeting was cancelled. Per deployment: the kind of job, length, robots, the month agreed, the
 * latest mark with whose it is, its status and, under a stopped one, what each side recorded. Never the site. With them,
 * the counts of the company's record over the same deployments; `again` leaves here only inside a count of at least
 * `MIN_ANSWERS_SHOWN` answers.
 */
export async function companyDeploymentsOf(companyId: string, nowMs = Date.now()): Promise<{ history: DeploymentHistory; counts: DeploymentCounts }> {
  const store = requireDb();
  const rows = await listableAgreements(store.collection(DEPLOYMENT_AGREEMENTS_COLLECTION).where("companyId", "==", companyId));
  const live = (await Promise.all(rows.map(async row => {
    const intro = (await store.collection("inboundRequests").doc(String(row.data.requestId)).collection(INTRODUCTIONS_COLLECTION).doc(companyId).get()).data();
    return !intro || typeof intro.cancelledAtIso === "string" ? null : { row, intro, marks: deploymentMarksOf(intro) };
  }))).filter((entry): entry is { row: { id: string; data: Data }; intro: Data; marks: DeploymentMark[] } => entry !== null)
    .sort((a, b) => String(b.row.data.agreedAtIso).localeCompare(String(a.row.data.agreedAtIso)))
    .map(entry => ({ ...entry, ...deploymentStatusOf(entry.row.data, entry.marks, { endMs: agreedEndOfIntro(entry.intro), nowMs }) }));
  const items: DeploymentHistoryItem[] = live.slice(0, HISTORY_ITEMS_SHOWN).map(({ row, marks, status, recorded }) => {
    // The latest mark as before: how a deployment ended is in its status and recorded lines, not here.
    const last = marks[marks.length - 1];
    const latest = last ? { by: last.by, state: last.state, atIso: last.atIso } : undefined;
    return { kind: (typeof row.data.kind === "string" ? row.data.kind : null) as OfferJobType | null, weeks: Number(row.data.weeks) || 1,
      robots: Number(row.data.robots) || 1, agreedMonth: String(row.data.agreedAtIso).slice(0, 7), ...(latest ? { latestMark: latest } : {}),
      status, recorded };
  });

  let reachedWorking = 0, workingPast90 = 0;
  const daysToWorking: number[] = [];
  // One answer per site (the agreement's first poster key, else the job): its first revealed answer.
  const bySite = new Map<string, { successRule: string; again: string; atMs: number }>();
  for (const { row, intro, marks, status } of live) {
    const firstWorking = marks.find(mark => mark.state === "robot_working");
    if (firstWorking) {
      reachedWorking += 1;
      const workingMs = Date.parse(firstWorking.atIso), agreedMs = Date.parse(String(row.data.agreedAtIso));
      // Only days on Fullshift: from the later of the agreement and the first "Doing the job" of the current run.
      const runWorking = currentRunOf(marks).find(mark => mark.state === "robot_working");
      const sinceMs = Math.max(runWorking ? Date.parse(runWorking.atIso) : NaN, Number.isFinite(agreedMs) ? agreedMs : -Infinity);
      if (status === "doing_the_job" && Number.isFinite(sinceMs) && sinceMs <= nowMs - WORKING_PAST_MS) workingPast90 += 1;
      // A mark dated before the agreement is left out, not read as 0 days.
      if (Number.isFinite(workingMs) && Number.isFinite(agreedMs) && workingMs >= agreedMs) daysToWorking.push(Math.floor((workingMs - agreedMs) / DAY_MS));
    }
    // The end questions are asked only under `.2`; a site's answers are counted once revealed to both sides.
    if (!finalTermsShowsEnding(row.data.companyStatementVersion, row.data.siteStatementVersion)) continue;
    const reviews = sanitizeDeploymentReviews(intro.deploymentReviews);
    if (!reviews.site || !reviewRevealed(reviews, nowMs)) continue;
    const posterKey = Array.isArray(row.data.posterKeys) && typeof row.data.posterKeys[0] === "string" && row.data.posterKeys[0]
      ? `poster:${row.data.posterKeys[0]}` : `job:${String(row.data.requestId)}`;
    // Ordered by when the answers were revealed, never by when the site answered: an answer not yet revealed must not move
    // which sites a count is over.
    const atMs = reviewRevealedAtMs(reviews, "site") ?? Infinity, held = bySite.get(posterKey);
    if (!held || atMs < held.atMs) bySite.set(posterKey, { successRule: reviews.site.successRule, again: reviews.site.again, atMs });
  }
  // "Success rule met" over every site; "Sites would work with them again" only over whole groups of `MIN_ANSWERS_SHOWN` sites,
  // first revealed first, so one site's answer never moves the count by itself.
  const sites = [...bySite.values()].sort((a, b) => a.atMs - b.atMs);
  const grouped = sites.slice(0, sites.length - (sites.length % MIN_ANSWERS_SHOWN));
  const answers = { successRule: { n: sites.filter(site => site.successRule === "yes").length, m: sites.length },
    again: { n: grouped.filter(site => site.again === "yes").length, m: grouped.length } };
  daysToWorking.sort((a, b) => a - b);
  const counts: DeploymentCounts = { deployments: live.length, reachedWorking, workingPast90,
    finishedAsAgreed: live.filter(entry => entry.status === "finished_as_agreed").length,
    stoppedEarly: live.filter(entry => entry.status === "stopped_early").length,
    ...(daysToWorking.length >= TYPICAL_DAYS_MIN ? { typicalDaysToWorking: daysToWorking[Math.floor((daysToWorking.length - 1) / 2)] } : {}),
    ...(answers.successRule.m >= MIN_ANSWERS_SHOWN ? { successRuleMet: answers.successRule } : {}),
    ...(answers.again.m >= MIN_ANSWERS_SHOWN ? { wouldWorkAgain: answers.again } : {}) };
  return { history: { count: live.length, items }, counts };
}

/** A company's deployments agreed on Fullshift for its public page (`companyDeploymentsOf`). */
export async function deploymentHistoryOf(companyId: string): Promise<DeploymentHistory> {
  return (await companyDeploymentsOf(companyId)).history;
}

/** How many deployments agreed on Fullshift a company has (for a site's card). */
export async function deploymentCountOf(companyId: string): Promise<number> {
  return (await listableAgreements(requireDb().collection(DEPLOYMENT_AGREEMENTS_COLLECTION).where("companyId", "==", companyId))).length;
}

/** How many deployments the same proven poster has agreed (for a company's page); never with whom. */
export async function siteAgreedCount(record: Data): Promise<number> {
  const { provenPosterKeys } = await import("./sitePoster");
  const keys = provenPosterKeys(record);
  if (!keys.length) return 0;
  const store = requireDb();
  const ids = new Set<string>();
  for (const key of keys)
    for (const row of await listableAgreements(store.collection(DEPLOYMENT_AGREEMENTS_COLLECTION).where("posterKeys", "array-contains", key)))
      ids.add(row.id);
  return ids.size;
}

/** The count on a site's cards, read on every poll of its page, so kept a few minutes; forgotten when one is agreed. */
const agreedCounts = sharedReadByKey(deploymentCountOf, 5 * 60_000);

/** What a site's card says of a company: its count, and its public page's path when it is listed; null for none. */
export async function deploymentsAgreedFor(companyId: string): Promise<DeploymentsAgreed | null> {
  const count = await agreedCounts.get(companyId);
  if (count < 1) return null;
  const store = requireDb();
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  const [company, offer, { isListable }] = await Promise.all([store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(s => s.data()),
    store.collection("pilotOffers").doc(companyId).get().then(s => s.data()), import("./companyProfiles")]);
  return { count, companyPath: isListable(companyId, company, offer) ? `/companies/${String(offer!.publicSlug)}` : null };
}

/**
 * The site's applicant rows with "<n> deployments agreed on Fullshift" on each row whose company's name the page shows
 * (`applicant` or `company`), so a link to its public page names nobody the page does not already name. Offer cards are
 * annotated where they are built (`siteOffersFor`). Never throws: a count that cannot be read is left off.
 */
export async function annotateDeployments<A extends { entries: Array<Data> } | null | undefined>(record: Data, activity: A): Promise<{ activity: A }> {
  if (!activity) return { activity };
  try {
    const { storedAliases } = await import("./jobCompanies");
    const idByAlias = new Map(Object.entries(storedAliases(record)).map(([id, letter]) => [`Company ${letter}`, id]));
    const entries = await Promise.all(activity.entries.map(async entry => {
      const id = entry.kind === "answered" && (entry.applicant || entry.company) ? idByAlias.get(String(entry.alias)) : undefined;
      const deployments = id ? await deploymentsAgreedFor(id).catch(() => null) : null;
      return deployments ? { ...entry, deployments } : entry;
    }));
    return { activity: { ...activity, entries } as A };
  } catch (error) {
    logger.warn({ error }, "Deployments agreed could not be counted for the job page; the cards say nothing of them");
    return { activity };
  }
}
