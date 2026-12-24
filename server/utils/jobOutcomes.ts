/**
 * Outcome questions after an introduction (PACKAGE_E E8). No person at Fullshift is in the loop.
 *
 * Fourteen, 45 and 90 days after a site asked for an introduction, each side gets one email, unless final terms are
 * agreed or that side recorded something since the previous date (`outcomeQuestionDayApplies`): "How did
 * it go with {the other side's name}?", one sentence, and one signed link per answer (`OUTCOME_STATES`: no contact yet, we
 * met, a site visit booked or done, a deployment agreed, a robot on site, a robot doing the job, a robot stopped, not going
 * ahead). The site gets one
 * email per round per job (owner-approved 2026-11-30, X-3): when one of its introductions on a job is owed a question, the
 * email asks about every introduction on that job whose own date falls within the next `SITE_ROUND_GATHER_MS` (7 days) and
 * that was not asked for that date, one section of answer links per company (`queueSiteOutcomeRound`); a round about one
 * introduction is that introduction's own email, as before. Each introduction it asks about is marked
 * (`siteOutcomeAsked.d{day}`), so it is asked once per date. A company still gets its own email per introduction. A click opens a
 * confirm page (a GET records nothing: email scanners follow links); its one press records the answer, and on "Not
 * going ahead" each of its buttons is one reason from a closed list (`NOT_GOING_AHEAD_REASONS`) or none. Recording
 * appends `{ by, state, atIso, reason? }` to the introduction's `outcomes` array and sets `latestOutcomeBySide`
 * (`{ site?, company? }`, each `{ state, atIso, reason }`, `reason` null when none), the latest answer of each side.
 * Nothing here is a billable event or touches one.
 *
 * One record (owner-approved 2026-11-30, X-3): the site's emailed "Site visit booked or done" and "Deployment agreed" set
 * the marks its job page shows (`progress.visitAtIso`, `progress.pilotAtIso`), and its page marks are recorded as its
 * answers (`markIntroductionProgress`), so an answer given in either place shows in the other.
 *
 * An internal test job (owner, 2026-11-25) is asked only about its introduction to Fullshift's internal test company,
 * and only at the internal test inbox (both sides of that introduction are that inbox); the signed internal route can
 * ask a date's question at once (`queueInternalTestOutcomeQuestions`), so an engineering session need not wait 14 days.
 *
 * The rules of when a question is owed are in `jobOutcomeGate.ts`, which the outbox also runs before
 * it sends. Each question is queued under a document id fixed by job, company, side and date, so a
 * sweep run twice queues it once. Each side already knows the other's name from the introduction;
 * the email names it and says nothing else about the other side.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { FINAL_OUTCOME_STATES, OUTCOME_STATES, OUTCOME_STATE_LABELS, isNotGoingAheadReason, type NotGoingAheadReason, type OutcomeState }
  from "../../client/src/lib/jobOutcomeStates";
import type { StoppedEarlyReason, StoppedEnding } from "../../client/src/lib/deploymentRecord";
import { logger } from "../logger";
import { createAutomationLeaderLease, type AutomationLeaderLease } from "./automationLeaderLease";
import { enqueueOutbox } from "./captureOutbox";
import { decryptFieldValue } from "./field-encryption";
import {
  INTRODUCTIONS_SUBCOLLECTION, JOB_OUTCOME_QUESTION_KIND, dueOutcomeQuestionDay, introductionTakesOutcomeQuestions, nextOutcomeQuestionDueAtMs,
  outcomeQuestionKey, outcomeQuestionsEnded, outcomesOf, siteOutcomeRoundKey, stoppedFieldsOf, type IntroductionLike, type OutcomeQuestionDay,
  type OutcomeRecord,
} from "./jobOutcomeGate";
import { agreementShowsEnding } from "./finalTermsRecord";
import { noSuperseded } from "./introductionRecord";
import { askForReview, reviewAwaiting, reviewDueAtMs } from "./deploymentReviews";
import { isInternalTestInbox, loadInternalTestCompany } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { createJobOutcomeToken, verifyJobOutcomeToken, type OutcomeSide } from "./jobOutcomeToken";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { recordWorkerLoopPass } from "./workerHeartbeat";
import { appOrigin } from "./appOrigin";
import { backfillDuePage, dueDocs, OUTCOME_QUESTIONS_DUE_FIELD, setNextDue, stampDueIfMissing } from "./dueSweep";

export { outcomeQuestionIsCurrent, OUTCOME_QUESTION_DAYS, type OutcomeRecord } from "./jobOutcomeGate";
export { OUTCOME_STATE_LABELS, OUTCOME_STATES, outcomeLabel, type OutcomeState } from "../../client/src/lib/jobOutcomeStates";

/** The introduction's latest answer of each side, as recorded beside `outcomes`; `reason` is null when none was given. */
export const LATEST_OUTCOME_FIELD = "latestOutcomeBySide";
/** `ending` and `stoppedReason` only when that answer recorded them (a "Robot stopped" under `.2` terms). */
export type LatestOutcomeBySide = Partial<Record<OutcomeSide, { state: OutcomeState; atIso: string; reason: NotGoingAheadReason | null;
  ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }>>;

/* ----------------------------------------------------------------- reading */

/** The current answer of each side and the latest of both. For the admin console. */
export function latestOutcome(introduction: IntroductionLike | null | undefined): {
  site: OutcomeRecord | null; company: OutcomeRecord | null; latest: OutcomeRecord | null;
} {
  let site: OutcomeRecord | null = null, company: OutcomeRecord | null = null, latest: OutcomeRecord | null = null;
  // Recorded in order; a later entry wins a tie on time.
  const later = (a: OutcomeRecord | null, b: OutcomeRecord) => !a || Date.parse(b.atIso) >= Date.parse(a.atIso) ? b : a;
  for (const record of outcomesOf(introduction)) {
    if (record.by === "site") site = later(site, record); else company = later(company, record);
    latest = later(latest, record);
  }
  return { site, company, latest };
}

/* ------------------------------------------------------------------ emails */


export const outcomeQuestionSubject = (otherSide: string) => `How did it go with ${otherSide}?`;
/** Two presses, not one: the link opens a page whose button records it (review S2). */
export const outcomeQuestionSentence = (otherSide: string) => `Press one to tell us what happened with ${otherSide}.`;

/** The signed answer links of one question to one side, one per answer offered, in order. */
export function outcomeAnswerLinks(params: { requestId: string; companyId: string; side: OutcomeSide; nowMs?: number }):
  Array<{ state: OutcomeState; label: string; url: string }> {
  const origin = appOrigin();
  return OUTCOME_STATES.map(state => ({ state, label: OUTCOME_STATE_LABELS[state],
    url: `${origin}/api/job-outcomes/${createJobOutcomeToken({ requestId: params.requestId, companyId: params.companyId,
      by: params.side, state, nowMs: params.nowMs })}` }));
}

/**
 * The one email to one side: one sentence, then the answers as signed links. Nothing else. Each answer is its own
 * "Label:" paragraph followed by its link, so the HTML part draws one labelled button per answer (`emailLayout.ts`).
 */
export function buildOutcomeQuestionEmail(params: { requestId: string; companyId: string; side: OutcomeSide; otherSideName: string;
  nowMs?: number }): { subject: string; body: string } {
  const links = outcomeAnswerLinks(params).map(link => `${link.label}:\n${link.url}`);
  return { subject: outcomeQuestionSubject(params.otherSideName),
    body: `${outcomeQuestionSentence(params.otherSideName)}\n\n${links.join("\n\n")}` };
}

/** The site's one email about several introductions on its job (X-3): a section of answer links per company, by name. */
export function buildSiteOutcomeRoundEmail(params: { requestId: string; companies: ReadonlyArray<{ companyId: string; name: string }>;
  nowMs?: number }): { subject: string; body: string } {
  const companies = [...params.companies].sort((a, b) => a.name.localeCompare(b.name));
  const sections = companies.map(company => [company.name, ...outcomeAnswerLinks({ requestId: params.requestId,
    companyId: company.companyId, side: "site", nowMs: params.nowMs }).map(link => `${link.label}:\n${link.url}`)].join("\n\n"));
  return { subject: `How did it go with the ${companies.length} companies you met?`,
    body: `Press one answer under each company to tell us what happened with it.\n\n${sections.join("\n\n")}` };
}

/**
 * A stored field as text; null when it is empty. A value that cannot be decrypted now (a key service that does not
 * answer) throws: the sweep then marks the job failed and looks again shortly. Read as null, it dropped the recipient
 * silently, and since the sweep reads a job again only on its next question day (`OUTCOME_QUESTIONS_DUE_FIELD`), the
 * round it owed was skipped for good (review of #1500, 2026-12-02).
 */
async function plain(value: unknown): Promise<string | null> {
  if (value === null || value === undefined) return null;
  const text = String(await decryptFieldValue(value as never)).trim();
  return text || null;
}

const isEmail = (value: string | null): value is string => Boolean(value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
const record = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** Who gets which question: each side's own address, and the other side's name only. */
async function recipientsOf(introduction: IntroductionLike): Promise<Array<{ side: OutcomeSide; to: string; otherSideName: string }>> {
  const site = record(introduction.siteShared), company = record(introduction.companyShared);
  const [siteName, siteEmail, siteLocation, companyName, companyEmail] = await Promise.all([
    plain(site.name), plain(site.email), plain(site.location), plain(company.company), plain(company.email)]);
  const out: Array<{ side: OutcomeSide; to: string; otherSideName: string }> = [];
  // A side with no address, or whose counterpart has no name to ask about, is not asked: nothing is made up.
  if (isEmail(siteEmail) && companyName) out.push({ side: "site", to: siteEmail, otherSideName: companyName });
  // A job from the public start form stores its typed address as the site's name: the company is asked about "the
  // site at" that address, which the introduction already gave it.
  if (isEmail(companyEmail) && siteName) out.push({ side: "company", to: companyEmail,
    otherSideName: siteName === siteLocation ? `the site at ${siteName}` : siteName });
  return out;
}

/* ------------------------------------------------------------------- sweep */

export interface OutcomeSweepSummary { examined: number; queued: number }

/**
 * How far ahead a site's round reaches (X-3): an introduction whose own date for the site falls within this of a round
 * that is due is asked in it, so introductions made days apart are asked in one email.
 */
export const SITE_ROUND_GATHER_MS = 7 * 24 * 60 * 60 * 1000;

const SWEEP_PAGE = 200;
/** At most this many jobs a pass, the longest due first. */
const DUE_JOBS_PER_PASS = 50;
/** A job whose question could not be queued is read again at the next pass. */
const RETRY_AFTER_MS = 15 * 60_000;
const BACKFILL = "job_outcome_questions_due_backfill";

/** `inboundRequests/{requestId}/introductions/{companyId}`, or null for any other path. */
export function introductionPath(path: string): { requestId: string; companyId: string } | null {
  const parts = path.split("/");
  if (parts.length !== 4 || parts[0] !== "inboundRequests" || parts[2] !== INTRODUCTIONS_SUBCOLLECTION || !parts[1] || !parts[3]) return null;
  return { requestId: parts[1], companyId: parts[3] };
}

/**
 * Queue the questions of one introduction that `dayFor` names, one per side: each to that side's own address, and on an
 * internal test job only to the internal test inbox. Returns how many were new rows, and whether a write failed.
 */
async function queueOwedQuestions(requestId: string, companyId: string, introduction: IntroductionLike, record: Record<string, unknown>,
  dayFor: (side: OutcomeSide) => OutcomeQuestionDay | null, nowMs: number, queuedKeys?: string[]):
  Promise<{ queued: number; failed: boolean }> {
  let queued = 0, failed = false;
  for (const recipient of await recipientsOf(introduction)) {
    const day = dayFor(recipient.side);
    if (day === null) continue;
    if (isInternalTestJob(record) && !isInternalTestInbox(recipient.to)) continue;
    const email = buildOutcomeQuestionEmail({ requestId, companyId, side: recipient.side, otherSideName: recipient.otherSideName, nowMs });
    const idempotencyKey = outcomeQuestionKey(requestId, companyId, recipient.side, day);
    const written = await enqueueOutbox({ idempotencyKey, requestId, kind: JOB_OUTCOME_QUESTION_KIND, to: recipient.to,
      subject: email.subject, body: email.body });
    if (written.enqueued) { queued += 1; queuedKeys?.push(idempotencyKey); }
    if (written.failed) failed = true;
  }
  return { queued, failed };
}

/** Every introduction on one job, a page at a time. */
async function jobIntroductions(jobRef: FirebaseFirestore.DocumentReference, tx?: FirebaseFirestore.Transaction) {
  const out: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let after: string | null = null;
  for (;;) {
    let query = jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).orderBy("__name__").limit(SWEEP_PAGE);
    if (after) query = query.startAfter(after);
    const page = tx ? await tx.get(query) : await query.get();
    out.push(...page.docs);
    if (page.docs.length < SWEEP_PAGE) return out;
    after = page.docs[page.docs.length - 1].id;
  }
}

/**
 * The questions owed now on one job: each company's own, and the site's one round (X-3). Returns whether anything could
 * not be queued, so the job is read again at the next pass.
 */
async function queueJobOutcomeQuestions(requestId: string, record: Record<string, unknown> | null, nowMs: number,
  summary: OutcomeSweepSummary): Promise<boolean> {
  const store = db!;
  let failed = false, siteRound = false;
  for (const doc of await jobIntroductions(store.collection("inboundRequests").doc(requestId))) {
    summary.examined += 1;
    const data = doc.data() as IntroductionLike;
    // Each side's own date: one side's final answer never ends the other's questions.
    const dueFor = (side: OutcomeSide): OutcomeQuestionDay | null => dueOutcomeQuestionDay(data, nowMs, side);
    // The end questions of `.2` terms whose agreed end has passed, to each side not yet asked or answered (`deploymentReviews.ts`).
    const endMs = reviewDueAtMs(data as Record<string, unknown>);
    const reviewSides = endMs !== null && nowMs > endMs ? (["site", "company"] as const).filter(side => reviewAwaiting(data as Record<string, unknown>, side)) : [];
    if (dueFor("site") === null && dueFor("company") === null && !reviewSides.length) continue;
    try {
      // On an internal test job, only its introduction to the internal test company is asked about (read per introduction).
      const company = record && isInternalTestJob(record)
        ? (await store.collection("robotTeamAccess").doc(doc.id).get()).data() as Record<string, unknown> | undefined : undefined;
      if (!introductionTakesOutcomeQuestions(record, doc.id, company)) continue;
      for (const side of reviewSides) await askForReview({ requestId, companyId: doc.id, side }, () => new Date(nowMs));
      // The company's own question here; the site's, one per round per job, below (X-3).
      const asked = await queueOwedQuestions(requestId, doc.id, data, record!, side => side === "company" ? dueFor(side) : null, nowMs);
      summary.queued += asked.queued;
      if (asked.failed) failed = true;
      const siteDay = dueFor("site");
      if (siteDay !== null && typeof (data as { siteOutcomeAsked?: Record<string, unknown> }).siteOutcomeAsked?.[`d${siteDay}`] !== "string")
        siteRound = true;
    } catch (error) {
      failed = true;
      logger.warn({ error, requestId }, "Could not queue an outcome question; the next sweep tries again");
    }
  }
  if (siteRound) {
    try { summary.queued += await queueSiteOutcomeRound(requestId, nowMs); }
    catch (error) { failed = true; logger.warn({ error, requestId }, "Could not queue the site's outcome questions; the next sweep tries again"); }
  }
  return failed;
}

/** When the job is next owed a question, from its introductions as they are now; null once none is left or it is withdrawn. */
async function nextJobDueAtMs(jobRef: FirebaseFirestore.DocumentReference, record: Record<string, unknown>, nowMs: number,
  tx: FirebaseFirestore.Transaction): Promise<number | null> {
  if (projectWebsiteCaptureRights(record).consent_revoked || record.capture_withdrawal) return null;
  const introductions = (await jobIntroductions(jobRef, tx)).map(doc => doc.data() as IntroductionLike);
  return nextOutcomeQuestionDueAtMs(introductions, nowMs);
}

/**
 * Queue every question owed now. Idempotent: each question's outbox document id is fixed, so a second
 * pass (or a second process) queues nothing new. The outbox re-checks the same rules before it sends.
 *
 * Only jobs that are due are read (`OUTCOME_QUESTIONS_DUE_FIELD`, set when an introduction is made and after each look to
 * the next question day of any of its introductions), not every introduction ever. Jobs whose introductions were made
 * before that field are given it by a lazy backfill over every introduction, a few pages a pass (`dueSweep.ts`).
 */
export async function sweepOutcomeQuestions(options: { now?: Date } = {}): Promise<OutcomeSweepSummary> {
  const summary: OutcomeSweepSummary = { examined: 0, queued: 0 };
  if (!db) return summary;
  const store = db;
  const nowMs = (options.now ?? new Date()).getTime();
  const stamped = new Set<string>();
  await backfillDuePage({ name: BACKFILL, query: store.collectionGroup(INTRODUCTIONS_SUBCOLLECTION), pageSize: SWEEP_PAGE, pages: 10,
    nowMs, cursorOf: doc => doc.ref.path, visit: async doc => {
      const where = introductionPath(doc.ref.path);
      if (!where || stamped.has(where.requestId)) return;
      stamped.add(where.requestId);
      // Due now: the look reads every introduction on the job and sets the next time from them.
      await stampDueIfMissing(store.collection("inboundRequests").doc(where.requestId), OUTCOME_QUESTIONS_DUE_FIELD, nowMs);
    } });
  for (const job of await dueDocs("inboundRequests", OUTCOME_QUESTIONS_DUE_FIELD, nowMs, DUE_JOBS_PER_PASS)) {
    const record = (job.data() ?? null) as Record<string, unknown> | null;
    let failed = true;
    try { failed = await queueJobOutcomeQuestions(job.id, record, nowMs, summary); }
    catch (error) { logger.warn({ error, requestId: job.id }, "Could not read a job's introductions; the next sweep tries again"); }
    try {
      await setNextDue(job.ref, OUTCOME_QUESTIONS_DUE_FIELD, record?.[OUTCOME_QUESTIONS_DUE_FIELD], async (current, tx) => {
        const next = await nextJobDueAtMs(job.ref, current, nowMs, tx);
        return failed ? Math.min(next ?? Infinity, nowMs + RETRY_AFTER_MS) : next;
      });
    } catch (error) {
      logger.warn({ error, requestId: job.id }, "Could not set when the job's next outcome question is due; it is read again next pass");
    }
  }
  return summary;
}

/** Whether the site was already asked about this introduction for this date: its mark, or its own email from before. */
async function siteAskedFor(tx: FirebaseFirestore.Transaction, requestId: string, companyId: string, intro: Record<string, any>,
  day: OutcomeQuestionDay): Promise<boolean> {
  if (typeof intro.siteOutcomeAsked?.[`d${day}`] === "string") return true;
  const { CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  return (await tx.get(db!.collection(CAPTURE_OUTBOX_COLLECTION).doc(outcomeQuestionKey(requestId, companyId, "site", day)))).exists;
}

/**
 * The site's questions on one job (X-3), in one transaction: when one introduction is owed the site's question now, one
 * email asks about every introduction on the job that takes questions and whose own next date falls within
 * `SITE_ROUND_GATHER_MS`, not yet asked for that date. One introduction: its own email and key, as before; several: one
 * email, a section per company, keyed by the set (`siteOutcomeRoundKey`). Each one asked is marked for its date. On an
 * internal test job only the internal test company's introduction is asked about, and only at the internal test inbox.
 * Returns how many emails were queued.
 */
export async function queueSiteOutcomeRound(requestId: string, nowMs: number): Promise<number> {
  if (!db) return 0;
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(requestId);
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  return store.runTransaction(async tx => {
    const record = (await tx.get(jobRef)).data() as Record<string, unknown> | undefined;
    if (!record) return 0;
    const intros = (await tx.get(jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).limit(SWEEP_PAGE))).docs;
    const asked: Array<{ ref: FirebaseFirestore.DocumentReference; companyId: string; day: OutcomeQuestionDay; dueNow: boolean;
      to: string; name: string }> = [];
    for (const doc of intros) {
      const data = (doc.data() ?? {}) as Record<string, any>;
      const company = isInternalTestJob(record) ? (await tx.get(store.collection("robotTeamAccess").doc(doc.id))).data() : undefined;
      if (!introductionTakesOutcomeQuestions(record, doc.id, company)) continue;
      const day = dueOutcomeQuestionDay(data, nowMs + SITE_ROUND_GATHER_MS, "site");
      if (day === null || await siteAskedFor(tx, requestId, doc.id, data, day)) continue;
      const site = (await recipientsOf(data)).find(recipient => recipient.side === "site");
      if (!site || (isInternalTestJob(record) && !isInternalTestInbox(site.to))) continue;
      asked.push({ ref: doc.ref, companyId: doc.id, day, dueNow: dueOutcomeQuestionDay(data, nowMs, "site") === day, to: site.to,
        name: site.otherSideName });
    }
    // A round goes only when one of its questions is due now; each address gets its own (one, on every real job).
    const rounds = [...new Set(asked.map(item => item.to))].map(to => asked.filter(item => item.to === to))
      .filter(round => round.some(item => item.dueNow));
    const rows: Array<{ round: typeof asked; key: string; email: { subject: string; body: string };
      ref: FirebaseFirestore.DocumentReference; exists: boolean }> = [];
    for (const round of rounds) {
      const one = round.length === 1;
      const key = one ? outcomeQuestionKey(requestId, round[0].companyId, "site", round[0].day) : siteOutcomeRoundKey(requestId, round);
      const email = one ? buildOutcomeQuestionEmail({ requestId, companyId: round[0].companyId, side: "site", otherSideName: round[0].name, nowMs })
        : buildSiteOutcomeRoundEmail({ requestId, companies: round.map(item => ({ companyId: item.companyId, name: item.name })), nowMs });
      const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key);
      rows.push({ round, key, email, ref, exists: (await tx.get(ref)).exists });
    }
    // Every read is above; the writes follow.
    let queued = 0;
    for (const { round, key, email, ref, exists } of rows) {
      if (!exists) {
        tx.create(ref, { ...buildOutboxEntry({ idempotencyKey: key, requestId, kind: JOB_OUTCOME_QUESTION_KIND, to: round[0].to,
          subject: email.subject, body: email.body }),
          ...(round.length > 1 ? { outcomeRound: round.map(item => ({ companyId: item.companyId, day: item.day })) } : {}) });
        queued += 1;
      }
      for (const item of round) tx.set(item.ref, { siteOutcomeAsked: { [`d${item.day}`]: key } }, { merge: true });
    }
    return queued;
  });
}

export function startJobOutcomeQuestionWorker(options: { intervalMs?: number; lease?: AutomationLeaderLease } = {}): () => unknown {
  // A pull request preview shares the production store and must never email a site or a company.
  if (process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true") return () => undefined;
  const lease = options.lease ?? createAutomationLeaderLease({ leaseName: "job-outcome-questions-leader" });
  lease.start();
  let stopped = false, running = false, timer: ReturnType<typeof setTimeout> | undefined;
  // The pass under way: a stop settles when it does (`gracefulShutdown.ts` waits), and only then hands back the lease.
  let current: Promise<void> = Promise.resolve();
  const tick = () => { current = run(); };
  const run = async () => {
    if (stopped) return;
    if (!running && lease.isLeader()) {
      running = true;
      try { await sweepOutcomeQuestions(); await recordWorkerLoopPass("outcome-questions"); }
      catch (error) { logger.error({ err: error }, "Outcome question sweep failed; it will retry"); }
      finally { running = false; }
    }
    if (!stopped) { timer = setTimeout(tick, options.intervalMs ?? 15 * 60_000); timer.unref?.(); }
  };
  timer = setTimeout(tick, 30_000); timer.unref?.();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    return running ? current.then(() => lease.stop()) : lease.stop();
  };
}

/* ------------------------------------------------------------------ answer */

export type OutcomeAnswerResult =
  | { ok: true; state: OutcomeState; recorded: boolean;
      /** The reason recorded with "Not going ahead", when the side chose one. */
      notGoingAheadReason?: NotGoingAheadReason;
      /** This side's own answer was already final ("Not going ahead", or "Installed" while offered): nothing more is
       * recorded for it (review S3). Never the other side's answer. */
      finalAlready?: OutcomeState }
  | { ok: false; reason: "invalid_link" | "not_found" | "closed" | "store_unavailable" };

/** The page's mark each emailed answer of the site's is (X-3): a visit, or a deployment agreed. */
const PAGE_MARK_OF: Partial<Record<OutcomeState, "visitAtIso" | "pilotAtIso">> = { site_visit: "visitAtIso", pilot_agreed: "pilotAtIso" };
/** The answers the site's page marks are (`markIntroductionProgress`), the other way. */
export const OUTCOME_OF_PAGE_MARK: Readonly<Record<"visit" | "pilot", OutcomeState>> = { visit: "site_visit", pilot: "pilot_agreed" };

/**
 * The introduction's page marks with the site's emailed answer in them, or null when it changes none: the date it answered
 * for a mark not set yet; a mark already set keeps its own date.
 */
function progressWithAnswer(intro: Record<string, any>, state: OutcomeState, now: Date): Record<string, unknown> | null {
  const field = PAGE_MARK_OF[state];
  const prior = intro.progress && typeof intro.progress === "object" ? intro.progress as Record<string, unknown> : {};
  if (!field || typeof prior[field] === "string") return null;
  return { ...prior, [field]: now.toISOString(), updatedAtIso: now.toISOString(), markedBy: "site" };
}

/** The latest answer of each side, as stored beside `outcomes`: every field written, `reason` null when none. */
export function latestBySide(outcomes: unknown[], finalTerms?: unknown): LatestOutcomeBySide {
  const latest = latestOutcome({ outcomes, finalTerms });
  const out: LatestOutcomeBySide = {};
  for (const side of ["site", "company"] as const) {
    const record = latest[side];
    if (record) out[side] = { state: record.state, atIso: record.atIso, reason: record.reason ?? null,
      ...(record.ending ? { ending: record.ending } : {}), ...(record.stoppedReason ? { stoppedReason: record.stoppedReason } : {}) };
  }
  return out;
}

/**
 * Record the answer a link carries, with `reason` (one of `NOT_GOING_AHEAD_REASONS`, pressed on the confirm page) only
 * for "Not going ahead"; any other value, or a reason on another answer, is not recorded. On "Robot stopped", `ending` and
 * after "early" `stoppedReason` (`deploymentRecord.ts`) are recorded only where both sides agreed the final terms under the
 * `.2` statements (`agreementShowsEnding`); elsewhere they are dropped and the answer is recorded as before. Refused for a bad, expired or
 * other-purpose link, a missing introduction, and the site's own answer on a job it withdrew. The same answer from the same side again
 * within the hour (a double click, a second tap on the confirm page) is recorded once. Never a billable event.
 */
const REPEAT_CLICK_MS = 60 * 60 * 1000;

export async function recordOutcomeAnswer(token: string, now = new Date(),
  options: { reason?: unknown; ending?: unknown; stoppedReason?: unknown } = {}): Promise<OutcomeAnswerResult> {
  const payload = verifyJobOutcomeToken(token, now.getTime());
  if (!payload) return { ok: false, reason: "invalid_link" };
  if (!db) return { ok: false, reason: "store_unavailable" };
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(payload.r);
  const introRef = jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).doc(payload.c);
  return store.runTransaction(async (tx): Promise<OutcomeAnswerResult> => {
    const [job, intro] = [await tx.get(jobRef), await tx.get(introRef)];
    if (!job.exists || !intro.exists) return { ok: false, reason: "not_found" };
    // After the site withdraws its job, its own answer is refused; the company's, to a question already sent about the
    // introduction made, is recorded (G-11, owner, 2026-11-30).
    if (payload.by === "site" && projectWebsiteCaptureRights(job.data()).consent_revoked) return { ok: false, reason: "closed" };
    const data = intro.data() as IntroductionLike;
    const existing = Array.isArray(data.outcomes) ? data.outcomes : [];
    // A no this side has since gone back on, in terms both agreed: not final, and a new no is a new answer.
    const wentBackOn = (record: Pick<OutcomeRecord, "state" | "atIso">) => record.state === "not_going_ahead"
      && noSuperseded(data as Record<string, unknown>, payload.by, record.atIso);
    // A final answer is final for the side that gave it (planner, 2026-11-12, S3): after its own "Installed" or "Not going
    // ahead", a later link of the same side records nothing and says what that side said. The other side's answer never
    // refuses this one, and is never said to it (stress test round 2, 2026-11-24).
    const final = existing.find(record => record && record.by === payload.by && FINAL_OUTCOME_STATES.has(record.state as OutcomeState)
      && !wentBackOn(record));
    if (final) return { ok: true, state: payload.state, recorded: false, finalAlready: final.state as OutcomeState };
    // The same link used twice records once, however long apart.
    const link = createHash("sha256").update(token).digest("hex");
    if (existing.some(record => (record as { link?: unknown })?.link === link && !wentBackOn(record))) return { ok: true, state: payload.state, recorded: false };
    const mine = latestOutcome(data)[payload.by];
    // A repeated click of the same answer within the hour is one answer; the same answer to a later question appends.
    if (mine?.state === payload.state && !wentBackOn(mine) && now.getTime() - Date.parse(mine.atIso) < REPEAT_CLICK_MS)
      return { ok: true, state: payload.state, recorded: false };
    const reason = payload.state === "not_going_ahead" && isNotGoingAheadReason(options.reason) ? options.reason : null;
    const ended = agreementShowsEnding(data as Record<string, unknown>)
      ? stoppedFieldsOf({ state: payload.state, ending: options.ending, stoppedReason: options.stoppedReason }) : {};
    const entry = { by: payload.by, state: payload.state, atIso: now.toISOString(), ...(reason ? { reason } : {}), ...ended, link } as OutcomeRecord;
    const outcomes = [...existing, entry];
    // One record (X-3): the site's "Site visit booked or done" or "Deployment agreed" is also the mark its job page shows.
    const progress = payload.by === "site" && typeof data.cancelledAtIso !== "string" ? progressWithAnswer(data, payload.state, now) : null;
    tx.update(introRef, { outcomes, [LATEST_OUTCOME_FIELD]: latestBySide(outcomes, data.finalTerms), ...(progress ? { progress } : {}) });
    return { ok: true, state: payload.state, recorded: true, ...(reason ? { notGoingAheadReason: reason } : {}) };
  });
}

/**
 * The confirm page of a "Robot stopped" link asks how it ended: only where both sides agreed the final terms under the `.2`
 * statements (`agreementShowsEnding`). False when the store cannot be read: the page then records the answer as before.
 */
export async function outcomeLinkAsksEnding(payload: { r: string; c: string; state: OutcomeState }): Promise<boolean> {
  if (payload.state !== "robot_stopped" || !db) return false;
  try {
    const intro = await db.collection("inboundRequests").doc(payload.r).collection(INTRODUCTIONS_SUBCOLLECTION).doc(payload.c).get();
    return agreementShowsEnding(intro.data());
  } catch (error) {
    logger.warn({ error }, "Could not read whether a stopped deployment's ending is asked; the confirm page asks none");
    return false;
  }
}

/* ------------------------------------------------------- the internal test company */

export type InternalTestOutcomeQuestionsResult =
  | { ok: true; queued: string[];
      /** Each side's answer links, as its email carries them: the pair is Fullshift's own, at the internal test inbox. */
      answers: Partial<Record<OutcomeSide, Array<{ state: OutcomeState; label: string; url: string }>>> }
  | { ok: false; reason: "store_unavailable" | "no_test_company" | "not_found" | "not_a_test_job" | "not_introduced" | "closed" };

/**
 * Ask a date's outcome question now, for an internal test job's introduction to the internal test company only (owner,
 * 2026-11-25), so an engineering session can test the follow-up end to end without waiting for the date. The same email,
 * the same row id as the sweep's for that date (so it is asked once either way), the same dispatch check, and only to the
 * internal test inbox. A side that already gave its final answer is not asked. Nothing billable is written.
 */
export async function queueInternalTestOutcomeQuestions(requestId: string, day: OutcomeQuestionDay, now = new Date()):
  Promise<InternalTestOutcomeQuestionsResult> {
  if (!db) return { ok: false, reason: "store_unavailable" };
  const company = await loadInternalTestCompany(db);
  if (!company) return { ok: false, reason: "no_test_company" };
  const job = (await db.collection("inboundRequests").doc(requestId).get()).data();
  if (!job) return { ok: false, reason: "not_found" };
  if (!isInternalTestJob(job)) return { ok: false, reason: "not_a_test_job" };
  const intro = (await db.collection("inboundRequests").doc(requestId).collection(INTRODUCTIONS_SUBCOLLECTION).doc(company.id).get())
    .data() as IntroductionLike | undefined;
  if (!intro || typeof intro.cancelledAtIso === "string") return { ok: false, reason: "not_introduced" };
  if (!introductionTakesOutcomeQuestions(job, company.id, company.record)) return { ok: false, reason: "closed" };
  const nowMs = now.getTime();
  const owed = (side: OutcomeSide) => outcomeQuestionsEnded(intro, side) ? null : day;
  const queued: string[] = [];
  await queueOwedQuestions(requestId, company.id, intro, job, owed, nowMs, queued);
  const answers: Partial<Record<OutcomeSide, Array<{ state: OutcomeState; label: string; url: string }>>> = {};
  for (const recipient of await recipientsOf(intro)) {
    if (owed(recipient.side) !== null && isInternalTestInbox(recipient.to))
      answers[recipient.side] = outcomeAnswerLinks({ requestId, companyId: company.id, side: recipient.side, nowMs });
  }
  return { ok: true, queued, answers };
}
