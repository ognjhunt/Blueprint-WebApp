/**
 * How it went: the end questions (spec 2026-12-09, "How it went"; words and shapes in `client/src/lib/deploymentRecord.ts`),
 * kept as `deploymentReviews` and `reviewAskedAtIso` on `inboundRequests/{job}/introductions/{company}`.
 *
 * - Open (`reviewOpen`) only where both sides agreed the terms under the `.2` statements, the meeting stands, and either
 *   side's latest mark is "Stopped" or the agreed end (`agreedEndMs`) has passed.
 * - One answer per side, never edited (`recordReview`): the site answers the success rule and `again`, the company `again`
 *   only; each records the version of the words under its questions. The site's press is refused after it withdrew its job,
 *   as its marks are; the company's is not.
 * - Privacy: `again` never leaves the server except inside a count, which is not built here. A page gets a `ReviewView`
 *   (`reviewViewFor`): whether the questions are open, whether this side answered, and the site's success-rule answer, to
 *   the site once it answered, to the company only once revealed (`reviewRevealed`). Nothing here logs an answer.
 * - "How did the deployment go?" (`askForReview`): one email per side per deployment, recorded in `reviewAskedAtIso`, to
 *   the other side at once when a side marks "Stopped" (`markDeployment`), and to each side not yet asked or answered by
 *   the outcome sweep once the agreed end passes (`jobOutcomes.ts`). The same outbox path, preview switch and suppression
 *   checks as the final-terms emails; none after the site withdrew its job. No amount; the site's name and address never.
 *
 * `finalTerms.ts` is read lazily: this module is read by `jobOutcomeGate.ts`, which the outbox imports.
 */
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import {
  REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION, SUCCESS_RULE_ANSWERS, agreedEndMs, isAgainAnswer, isSuccessRuleAnswer,
  reviewRevealed, sanitizeDeploymentReviews, type AgainAnswer, type ReviewView, type SuccessRuleAnswer,
} from "../../client/src/lib/deploymentRecord";
import { finalTermsShowsEnding } from "../../client/src/lib/finalTerms";
import { currentStopOf, deploymentMarksOf, storedVersionsOf } from "./finalTermsRecord";
import { INTRODUCTIONS_SUBCOLLECTION } from "./jobOutcomeGate";

type Data = Record<string, any>;
type Side = "site" | "company";

export const REVIEW_SITE_EMAIL_KIND = "deployment_review_site" as const;
export const REVIEW_COMPANY_EMAIL_KIND = "deployment_review_company" as const;
export const REVIEW_EMAIL_SUBJECT = "How did the deployment go?";

export type ReviewRefusal = "not_met" | "withdrawn" | "not_open" | "answered" | "statement" | "invalid";

function requireDb() {
  if (!db) throw new Error("deployment_reviews_store_unavailable");
  return db;
}

/* ------------------------------------------------------------------------------------------------ reads */

/** The latest version agreed on the introduction, or null. */
const latestAgreed = (intro: Data | null | undefined) => [...storedVersionsOf(intro)].reverse().find(version => version.status === "agreed") ?? null;

/** The agreed end of a `.2` agreement on the introduction; null for none, `.1`, or an end that cannot be worked out. */
export function agreedEndOf(intro: Data | null | undefined): number | null {
  const agreed = latestAgreed(intro);
  return agreed && finalTermsShowsEnding(agreed.companyStatementVersion, agreed.siteStatementVersion) ? agreedEndMs(agreed.terms) : null;
}

/**
 * Terms agreed under `.2` on both sides, the meeting stands, and the latest mark of either side is `robot_stopped` (the
 * current stop, `currentStopOf`: a later mark of either side that is not "Stopped" closes them) or the agreed end has passed.
 */
export function reviewOpen(intro: Record<string, unknown>, nowMs: number): boolean {
  if (!intro || typeof intro.cancelledAtIso === "string") return false;
  const agreed = latestAgreed(intro);
  if (!agreed || !finalTermsShowsEnding(agreed.companyStatementVersion, agreed.siteStatementVersion)) return false;
  if (currentStopOf(deploymentMarksOf(intro)).length) return true;
  const end = agreedEndMs(agreed.terms);
  return end !== null && nowMs > end;
}

/** The side has neither answered the end questions nor been emailed them. */
export function reviewAwaiting(intro: Data | null | undefined, side: Side): boolean {
  const asked = intro?.reviewAskedAtIso && typeof intro.reviewAskedAtIso === "object" ? intro.reviewAskedAtIso[side] : undefined;
  return !sanitizeDeploymentReviews(intro?.deploymentReviews)[side] && typeof asked !== "string";
}

/**
 * When the outcome sweep must read the job again for this introduction's end questions: the agreed end of a `.2`
 * agreement whose meeting stands while a side is still awaited (`reviewAwaiting`); else null.
 */
export function reviewDueAtMs(intro: Data | null | undefined): number | null {
  if (!intro || typeof intro.cancelledAtIso === "string") return null;
  if (!reviewAwaiting(intro, "site") && !reviewAwaiting(intro, "company")) return null;
  return agreedEndOf(intro);
}

/** What one side's page gets. Never carries `again`. */
export function reviewViewFor(intro: Record<string, unknown>, side: Side, nowMs: number): ReviewView {
  const reviews = sanitizeDeploymentReviews(intro?.deploymentReviews);
  const rule = reviews.site?.successRule;
  const shown = side === "site" ? Boolean(reviews.site) : reviewRevealed(reviews, nowMs);
  const own = reviews[side];
  return { open: reviewOpen(intro, nowMs), answered: Boolean(own), ...(own ? { answeredAtIso: own.atIso } : {}),
    ...(rule && shown ? { siteSuccessRule: rule } : {}) };
}

/** One side's view as the introduction is now, for a route's answer. */
export async function reviewViewOf(input: { requestId: string; companyId: string; side: Side }, nowMs = Date.now()): Promise<ReviewView> {
  const intro = (await requireDb().collection("inboundRequests").doc(input.requestId).collection(INTRODUCTIONS_SUBCOLLECTION)
    .doc(input.companyId).get()).data() ?? {};
  return reviewViewFor(intro, input.side, nowMs);
}

/* ------------------------------------------------------------------------------------------------ answer */

/** One side's answers, once. */
export async function recordReview(input: { requestId: string; companyId: string; side: Side; successRule?: SuccessRuleAnswer; again: AgainAnswer;
  statementVersion: string }, now: () => Date = () => new Date()): Promise<{ ok: true } | { ok: false; reason: ReviewRefusal }> {
  const store = requireDb();
  if (!isAgainAnswer(input.again)) return { ok: false, reason: "invalid" };
  if (input.side === "site" ? !isSuccessRuleAnswer(input.successRule) : input.successRule !== undefined) return { ok: false, reason: "invalid" };
  if (input.statementVersion !== (input.side === "site" ? REVIEW_SITE_STATEMENT_VERSION : REVIEW_COMPANY_STATEMENT_VERSION))
    return { ok: false, reason: "statement" };
  const { agreedDeploymentIn } = await import("./finalTerms");
  return store.runTransaction(async (tx): Promise<{ ok: true } | { ok: false; reason: ReviewRefusal }> => {
    const deployment = await agreedDeploymentIn(tx, input);
    if (!deployment.ok) return { ok: false, reason: deployment.reason === "not_agreed" ? "not_open" : deployment.reason };
    const at = now();
    if (!reviewOpen(deployment.intro, at.getTime())) return { ok: false, reason: "not_open" };
    const reviews = sanitizeDeploymentReviews(deployment.intro.deploymentReviews);
    if (reviews[input.side]) return { ok: false, reason: "answered" };
    const common = { again: input.again, atIso: at.toISOString(), statementVersion: input.statementVersion };
    const next = input.side === "site" ? { ...reviews, site: { successRule: input.successRule!, ...common } } : { ...reviews, company: common };
    tx.update(deployment.introRef, { deploymentReviews: next });
    return { ok: true };
  });
}

/* ------------------------------------------------------------------------------------------------ email */

/**
 * "How did the deployment go?" to one side. `other` is the other side as the reader already knows it: the company's name
 * for the site, "the site" for the company. Never an amount.
 */
export function reviewEmail(input: { reader: Side; other: string; title: string | null; jobUrl: string }): { subject: string; body: string } {
  const job = input.title ? `"${input.title}"` : input.reader === "site" ? "your job" : "this job";
  const body = input.reader === "site"
    ? `How did the deployment with ${input.other} go for ${job}? Answer two short questions on your job page.`
      + `\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen your job:\n${input.jobUrl}`
    : `How did the deployment with ${input.other} go for ${job}? Answer one short question on the job page.\n\nOpen the job:\n${input.jobUrl}`;
  return { subject: REVIEW_EMAIL_SUBJECT, body };
}

/** Emails that side once, if the questions are open, it has not answered, it was not asked before, and the job is not withdrawn. */
export async function askForReview(input: { requestId: string; companyId: string; side: Side }, now: () => Date = () => new Date()): Promise<void> {
  const store = requireDb();
  const { companyJobLink, mayEmail, previewOnly, siteEmailAddress, withdrawn } = await import("./finalTerms");
  if (previewOnly()) return;
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { SITE_RESPONSES_SECTION, toSection, withApplicantFirst } = await import("../../client/src/lib/jobPageSections");
  const { storedAliases } = await import("./jobCompanies");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  const { companyJobTitleFor } = await import("./companyJobTitle");
  // The job's one title, as its pages and other emails name it; read before the transaction.
  const title = await companyJobTitleFor(input.requestId);
  const jobRef = store.collection("inboundRequests").doc(input.requestId);
  const introRef = jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).doc(input.companyId);
  const companyRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId);
  await store.runTransaction(async tx => {
    const [job, intro, company] = [(await tx.get(jobRef)).data(), (await tx.get(introRef)).data(),
      ((await tx.get(companyRef)).data() ?? {}) as Data];
    if (!job || !intro || await withdrawn(job)) return;
    const at = now();
    if (!reviewOpen(intro, at.getTime()) || !reviewAwaiting(intro, input.side)) return;
    const to = input.side === "site" ? await siteEmailAddress(job) : String(company.email ?? "").trim().toLowerCase();
    if (!await mayEmail(tx, to)) return;
    const jobUrl = input.side === "site"
      ? withApplicantFirst(toSection(captureUploadUrlFor(input.requestId, "owner", { via: "email" }), SITE_RESPONSES_SECTION),
        storedAliases(job)[input.companyId] ?? null)
      : await companyJobLink(input.requestId, input.companyId, company, to);
    const other = input.side === "site" ? String(company.company ?? "").trim() || "the deployment company" : "the site";
    const message = reviewEmail({ reader: input.side, other, title, jobUrl });
    const kind = input.side === "site" ? REVIEW_SITE_EMAIL_KIND : REVIEW_COMPANY_EMAIL_KIND;
    // The ask's time is in the key: after a resume a side is asked again (`markDeployment`), and that ask is its own row.
    const key = `${kind}:${input.requestId}:${input.companyId}:${at.getTime()}`;
    const asked = intro.reviewAskedAtIso && typeof intro.reviewAskedAtIso === "object" ? intro.reviewAskedAtIso : {};
    tx.update(introRef, { reviewAskedAtIso: { ...asked, [input.side]: at.toISOString() } });
    tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key), buildOutboxEntry({ idempotencyKey: key, requestId: input.requestId,
      kind, to, subject: message.subject, body: message.body }));
  });
}

/**
 * The outbox's check before it sends a row (`captureOutbox.ts`): true for every other kind. "How did the deployment go?"
 * goes only while the job is not withdrawn, that side has not answered and the questions are still open; a problem's
 * email only while the job is not withdrawn.
 */
export async function deploymentEmailIsCurrent(entry: { kind: string; requestId: string; idempotencyKey?: string },
  tx?: FirebaseFirestore.Transaction, nowMs = Date.now()): Promise<boolean> {
  const { PROBLEM_COMPANY_EMAIL_KIND, PROBLEM_SITE_EMAIL_KIND } = await import("./deploymentProblems");
  const side: Side | null = entry.kind === REVIEW_SITE_EMAIL_KIND ? "site" : entry.kind === REVIEW_COMPANY_EMAIL_KIND ? "company" : null;
  const problem = entry.kind === PROBLEM_SITE_EMAIL_KIND || entry.kind === PROBLEM_COMPANY_EMAIL_KIND;
  if (!side && !problem) return true;
  const prefix = `${entry.kind}:${entry.requestId}:`;
  const companyId = entry.idempotencyKey?.startsWith(prefix) ? entry.idempotencyKey.slice(prefix.length).split(":")[0] : "";
  if (!companyId) return false;
  const jobRef = requireDb().collection("inboundRequests").doc(entry.requestId);
  const read = (ref: FirebaseFirestore.DocumentReference) => tx ? tx.get(ref) : ref.get();
  const job = (await read(jobRef)).data();
  const { withdrawn } = await import("./finalTerms");
  if (!job || await withdrawn(job)) return false;
  if (!side) return true;
  const intro = (await read(jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).doc(companyId))).data();
  return Boolean(intro) && !sanitizeDeploymentReviews(intro!.deploymentReviews)[side] && reviewOpen(intro!, nowMs);
}

/* ------------------------------------------------------------------------------------------------ routes */

const SUCCESS_RULE_CODES = SUCCESS_RULE_ANSWERS.map(item => item.code) as [SuccessRuleAnswer, ...SuccessRuleAnswer[]];
/** The site's route (strict; the route adds `alias`). */
export const siteReviewBodySchema = z.object({ successRule: z.enum(SUCCESS_RULE_CODES), again: z.enum(["yes", "no"]),
  statementVersion: z.string().trim().min(1).max(100) }).strict();
/** The company's route (strict): no success-rule answer. */
export const companyReviewBodySchema = z.object({ again: z.enum(["yes", "no"]), statementVersion: z.string().trim().min(1).max(100) }).strict();
export const REVIEW_INVALID = "Answer each question, then press again.";
/** The refusals both sides read alike; each route adds its own `not_met` and `withdrawn`. */
export const REVIEW_REFUSED = {
  not_open: "You can answer once the deployment has stopped or its agreed end has passed.",
  answered: "You have already answered. Your first answer stands.",
  statement: "The wording on this page has changed. Reload the page, read it, then press again.",
} as const;
