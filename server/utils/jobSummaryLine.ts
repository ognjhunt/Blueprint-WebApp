/**
 * The job's summary line (owner, 2026-11-29; `client/src/lib/jobSummaryLine.ts`): four phrases picked out of the site's
 * sentence by the `job_summary_line` lane, kept only when plain code finds every word in that sentence
 * (`checkJobSummaryFields`), and shown as four chips, labelled as Blueprint's, beside the site's own words.
 *
 * Privacy (a hard stop). The lane reads only the sentence exactly as a deployment company already reads it: after the
 * name check succeeded for that exact text (`siteSentenceForCompany`), or, for a described job with the name check off,
 * its deterministic reading (`describedJobWordsForCompany`). Before each pass the job is read again and the pass starts
 * only when the job is listed and what a company reads of its sentence now is exactly the text to be read
 * (`companyReadSentenceNow`): never the sentence as typed, never anything else of the site, never for a job no company
 * can see. A summary is shown only after the code check, and checked again on every read.
 *
 * Checked twice (owner, 2026-12-01: "we should be using AI/agents wherever possible / for checking as well as doing
 * work"): plain code keeps the chips that are the site's own words and read as short labels (`jobSummaryCheck`), then a
 * second small model reads the same text and those chips and plain code drops each it rejects (`jobSummaryReview.ts`);
 * when that reviewer cannot be had, the chips plain code kept stand.
 *
 * Stored by a digest of the exact text read (`inboundRequests/{job}/jobSummaryLines/{digest}`, Admin SDK only): the
 * phrases (`done`), or that the check or the reviewer refused them (`refused`, `refusedBy`), or that the site removed the
 * summary (`removed_by_site`). Where staff see what went wrong: the plain-code check's dropped places and its refusal
 * (`check`), and the reviewer's verdicts and one-line reasons (`review`). Each of the three is final for that text: no
 * new pass. A changed sentence is a new digest. The site's removal is stored against the digest of its own sentence
 * as well (`summaryLineSiteSentenceKey`, F-6, owner 2026-11-29), so it holds for that sentence however the text a
 * company reads is screened (the name check switched on or off, the site's held identity or the rules changed): no
 * summary is shown for it and no pass reads it.
 *
 * Money (a hard stop). Before each pass, its most possible cost is held against the job's one $40 cap with every ledger
 * of the job counted, in the transaction that claims it (`jobLaneSpend.ts`), and settled at the cost the run reports;
 * a pass the cap leaves no room for does not start. At most one successful pass per exact text, at most
 * `SUMMARY_LINE_ATTEMPTS_PER_TEXT` passes per text, and at most `SUMMARY_LINE_PASSES_PER_JOB` passes per job ever. A
 * pass plain code keeps gets one review, held and settled the same way (`jobSummaryReview.ts`), so at most as many. With
 * no provider the policy permits, no pass starts. `BLUEPRINT_JOB_SUMMARY_LINE` set to exactly `off` turns it all off:
 * no pass, nothing shown.
 *
 * It fails closed and silently: any failure, and the job simply has no summary line; the site's words show as before.
 */
import { createHash, randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { checkJobSummaryFields, jobSummaryCheck, type JobSummaryFields } from "../../client/src/lib/jobSummaryLine";
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { logger } from "../logger";
import { oneJobLaneClaimAtATime } from "./jobLaneClaims";
import { resetSummaryReviewForTests, reviewSummaryChips } from "./jobSummaryReview";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

export const SUMMARY_LINE_COLLECTION = "jobSummaryLines";
export const SUMMARY_LINE_SCHEMA = "job-summary-line.v1";
/**
 * The most passes one job may have ever: a site that rewords its sentence gets a new summary each time, up to this.
 * Twenty passes are held at most 20 × `passMaximumUsd` against the job's $40 cap (about $0.26 on the lane's default).
 */
export const SUMMARY_LINE_PASSES_PER_JOB = 20;
/** The most passes for one exact text: a pass that did not answer is tried again, after one minute, then four. */
export const SUMMARY_LINE_ATTEMPTS_PER_TEXT = 3;
/** A claimed pass that has not ended in this long is taken as lost (the process stopped) and may be claimed again. */
const CLAIM_LOST_AFTER_MS = 3 * 60_000;
const retryAfterMs = (attempts: number) => Math.min(60_000 * 4 ** Math.max(0, attempts - 1), 6 * 60 * 60_000);
/** After the job's cap or pass limit held a text, it is looked at again after this long (costs no paid call). */
const LIMIT_RECHECK_AFTER_MS = 60 * 60_000;
const BUDGET_DOC = "budget";
const JOB_ID = /^[A-Za-z0-9_-]{1,200}$/;
export const SUMMARY_LINE_KEY = /^[a-f0-9]{64}$/;

/** On unless `BLUEPRINT_JOB_SUMMARY_LINE` is exactly "off", read at each call. */
export function jobSummaryLineOn(): boolean {
  return process.env.BLUEPRINT_JOB_SUMMARY_LINE !== "off";
}

export function summaryLineKey(text: string): string {
  return createHash("sha256").update(`${SUMMARY_LINE_SCHEMA}\n${text}`).digest("hex");
}

/** The digest the site's removal is also stored under: of the site's own sentence as typed (`siteSentenceSource`). */
export function summaryLineSiteSentenceKey(siteSentence: string): string {
  return createHash("sha256").update(`${SUMMARY_LINE_SCHEMA}\nsite-sentence\n${siteSentence}`).digest("hex");
}

/** Whether the site removed the summary for its own sentence (`summaryLineSiteSentenceKey`). Reads one row. */
async function removedForSiteSentence(jobId: string, siteSentence: string): Promise<boolean> {
  if (!siteSentence.trim()) return false;
  const row = (await db!.collection("inboundRequests").doc(jobId).collection(SUMMARY_LINE_COLLECTION)
    .doc(summaryLineSiteSentenceKey(siteSentence)).get()).data();
  return row?.status === "removed_by_site";
}

/** A summary as a page shows it, with the digest of the text it was picked from (the site's remove press names it). */
export type SummaryLineRead = { fields: JobSummaryFields; key: string };

/* ------------------------------------------------------------------------------------------------- the pass */

/** A pass: the model's four phrases (unchecked), or null when it did not answer. A scripted pass may say what it cost. */
export type SummaryLinePicker = (input: { text: string; requestId: string }) =>
  Promise<Record<string, unknown> | { fields: Record<string, unknown> | null; costUsd?: number } | null>;

let pickerOverride: SummaryLinePicker | null = null;
/** Unit tests and the local journey harness only: a scripted pass in place of the model. Null puts the model back. */
export function useSummaryLinePicker(picker: SummaryLinePicker | null) {
  pickerOverride = picker;
}

async function pickerAvailable(): Promise<boolean> {
  if (pickerOverride) return true;
  const { getStructuredProviderOrder } = await import("../agents/provider-config");
  return getStructuredProviderOrder("job_summary_line").length > 0;
}

type PassResult = { fields: unknown; costUsd: number | null; basis: "reported_usage" | "no_provider_request" | "scripted" };

async function runPicker(text: string, requestId: string): Promise<PassResult> {
  if (pickerOverride) {
    const answer = await pickerOverride({ text, requestId });
    const scripted = answer && typeof answer === "object" && "fields" in answer ? answer as { fields: unknown; costUsd?: number } : null;
    return { fields: scripted ? scripted.fields : answer, costUsd: typeof scripted?.costUsd === "number" ? scripted.costUsd : 0, basis: "scripted" };
  }
  const [{ runAgentTask }, { runCostUsd }] = await Promise.all([import("../agents/runtime"), import("./jobLaneSpend")]);
  const result = await runAgentTask<{ text: string }, Record<string, unknown>>({
    kind: "job_summary_line", input: { text }, metadata: { request_id: requestId },
  }, { dispatchQueuedOnFinish: false, privacyRequestBinding: { request_id: requestId } });
  const costUsd = runCostUsd(result as { artifacts?: Record<string, unknown> });
  return { fields: result.status === "completed" ? result.output ?? null : null, costUsd,
    basis: costUsd === 0 ? "no_provider_request" : "reported_usage" };
}

/** The most one pass over `text` can cost (`laneRunMaximumUsd`), or null when it cannot be bounded: no pass starts. */
async function passMaximumUsd(text: string): Promise<number | null> {
  const [{ jobSummaryLineTask }, { laneRunMaximumUsd }] = await Promise.all([import("../agents/tasks/job-summary-line"),
    import("./jobLaneSpend")]);
  return laneRunMaximumUsd("job_summary_line", Buffer.byteLength(jobSummaryLineTask.build_prompt({ text }), "utf8"),
    { scripted: Boolean(pickerOverride) });
}

/**
 * What a deployment company reads of the job's sentence now, read afresh, or null when no company reads it: the job is
 * not listed, its site's identity cannot be read, or the name check has not succeeded for it. The text a pass may read.
 */
export async function companyReadSentenceNow(jobId: string): Promise<{ text: string; known: KnownSiteIdentity; siteSentence: string } | null> {
  const [{ loadCompanyJobAccess }, { knownSiteIdentity, siteSentenceForCompany, siteSentenceSource },
    { describedJobModelScreening, describedJobWordsForCompany }, { loadScreenings }] = await Promise.all([
    import("./teamJobAccess"), import("./companyJobPage"), import("./describedJob"), import("./freeTextScreening")]);
  const { record, access, brief } = await loadCompanyJobAccess(jobId);
  if (!record || !access.listed || projectWebsiteCaptureRights(record).consent_revoked) return null;
  // An older job listed as its card only (`olderJobCard.ts`) has no summary line: none is picked, nothing is spent.
  if ("card" in access && access.card === true) return null;
  const known = await knownSiteIdentity(record).catch(() => null);
  if (!known) return null;
  const described = "described" in access && access.described === true;
  const text = described && !describedJobModelScreening() ? describedJobWordsForCompany(siteSentenceSource(brief), known)
    : siteSentenceForCompany(brief, known, await loadScreenings(jobId));
  return text.trim() ? { text, known, siteSentence: siteSentenceSource(brief) } : null;
}

type Claim = { state: "claimed"; token: string; reservationId: string } | { state: "done"; fields: JobSummaryFields }
  | { state: "busy" | "final" | "limit" | "gone" };

const count = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 ? value as number : 0;

/**
 * Why no pass may start now for a text, from its row, or null when one may: a result or a final refusal or removal, a
 * pass under way, a failed pass waiting its retry or out of attempts, or a limit looked at again after an hour. Read
 * before anything else is read, and again inside the claim's transaction.
 */
function passWaits(row: Record<string, any> | undefined, nowMs: number): "done" | "final" | "busy" | "limit" | null {
  if (!row) return null;
  if (row.status === "done" && row.fields) return "done";
  if (row.status === "refused" || row.status === "removed_by_site") return "final";
  const attempts = count(row.attempts);
  if (row.status === "running" && nowMs - Number(row.claimedAtMs ?? 0) < CLAIM_LOST_AFTER_MS) return "busy";
  if (attempts >= SUMMARY_LINE_ATTEMPTS_PER_TEXT) return "final";
  if (row.status === "failed" && nowMs - Number(row.endedAtMs ?? 0) < retryAfterMs(attempts)) return "busy";
  if (row.status === "limit" && nowMs - Number(row.limitAtMs ?? 0) < LIMIT_RECHECK_AFTER_MS) return "limit";
  return null;
}

/**
 * In one transaction: a new pass claimed for this text, counted against the job's passes and held against its one
 * spending cap; or why not (a result for this text, a pass under way or waiting its retry, a limit, a withdrawn site).
 */
async function claimPass(jobId: string, key: string, maximumUsd: number, nowMs: number): Promise<Claim> {
  const store = db!;
  const { planJobLaneReservation } = await import("./jobLaneSpend");
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const ref = jobRef.collection(SUMMARY_LINE_COLLECTION).doc(key), budgetRef = jobRef.collection(SUMMARY_LINE_COLLECTION).doc(BUDGET_DOC);
  // One claim against the job's cap at a time, of any lane (`jobLaneClaims.ts`): the first status read's claim here and
  // the posting's free-text claim held the job's record and ledgers against each other, and the site's first tap waited.
  return oneJobLaneClaimAtATime(jobId, () => store.runTransaction(async (tx): Promise<Claim> => {
    const [record, row, budget] = [(await tx.get(jobRef)).data(), (await tx.get(ref)).data(), (await tx.get(budgetRef)).data()];
    if (!record || projectWebsiteCaptureRights(record).consent_revoked) return { state: "gone" };
    const waits = passWaits(row, nowMs);
    if (waits === "done") return { state: "done", fields: row!.fields as JobSummaryFields };
    if (waits) return { state: waits };
    const attempts = count(row?.attempts);
    const atIso = new Date(nowMs).toISOString();
    const limited = (limit: "job_passes" | "job_spending_cap"): Claim => {
      tx.set(ref, { schemaVersion: SUMMARY_LINE_SCHEMA, status: "limit", limit, limitAtMs: nowMs, limitAtIso: atIso }, { merge: true });
      return { state: "limit" };
    };
    const reservationId = `job_summary_line-${key.slice(0, 16)}-${count(budget?.passes) + 1}`;
    const hold = await planJobLaneReservation(tx, jobId, { lane: "job_summary_line", reservationId, maximumUsd });
    if (count(budget?.passes) >= SUMMARY_LINE_PASSES_PER_JOB) return limited("job_passes");
    if (hold.state === "no_job") return { state: "gone" };
    if (hold.state !== "fits") return limited("job_spending_cap");
    const token = randomUUID();
    hold.write(tx);
    tx.set(ref, { schemaVersion: SUMMARY_LINE_SCHEMA, status: "running", attempts: attempts + 1, claimedAtMs: nowMs,
      claimedAtIso: atIso, claimToken: token, reservationId, limit: null }, { merge: true });
    tx.set(budgetRef, { passes: count(budget?.passes) + 1, updatedAtIso: atIso }, { merge: true });
    return { state: "claimed", token, reservationId };
  }));
}

/** The pass's end, written only while the row is still this claim's (a site's removal during the pass stands). */
async function endPass(ref: FirebaseFirestore.DocumentReference, token: string, end: Record<string, unknown>): Promise<boolean> {
  return db!.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (row?.claimToken !== token || row.status !== "running") return false;
    tx.set(ref, end, { merge: true });
    return true;
  });
}

const inFlight = new Map<string, Promise<JobSummaryFields | null>>();

/** Start a pass for this exact text, without waiting (the next read shows its result). Never throws. */
export function requestSummaryLine(jobId: string, text: string): Promise<JobSummaryFields | null> {
  const flightKey = `${jobId}:${summaryLineKey(text)}`;
  let work = inFlight.get(flightKey);
  if (!work) {
    work = runOnce(jobId, text).catch(error => {
      logger.warn({ err: error, requestId: jobId }, "The job's summary line could not be made; the job shows the site's words only");
      return null;
    }).finally(() => inFlight.delete(flightKey));
    inFlight.set(flightKey, work);
  }
  return work;
}

async function runOnce(jobId: string, text: string): Promise<JobSummaryFields | null> {
  if (!db || !jobSummaryLineOn() || !JOB_ID.test(jobId) || !text.trim()) return null;
  if (!(await pickerAvailable())) return null;
  const key = summaryLineKey(text);
  const ref = db.collection("inboundRequests").doc(jobId).collection(SUMMARY_LINE_COLLECTION).doc(key);
  if (passWaits((await ref.get()).data(), Date.now())) return null;
  // Only the sentence a company reads now, of a job a company can see, and never one whose summary the site removed
  // (however it was screened then, F-6): else no pass.
  const now = await companyReadSentenceNow(jobId);
  if (!now || now.text !== text || await removedForSiteSentence(jobId, now.siteSentence)) return null;
  const maximumUsd = await passMaximumUsd(text);
  if (maximumUsd === null) return null;
  const claim = await claimPass(jobId, key, maximumUsd, Date.now());
  if (claim.state === "done") return checkJobSummaryFields(claim.fields, text, now.known);
  if (claim.state !== "claimed") return null;
  let pass: PassResult = { fields: null, costUsd: null, basis: "reported_usage" }, failure: string | null = null;
  try { pass = await runPicker(text, jobId); } catch (error) { failure = error instanceof Error ? error.name : "error"; }
  const { settleJobLaneSpend } = await import("./jobLaneSpend");
  // The hold settles at what the pass cost, or stays whole when that is not known (a throw included).
  await settleJobLaneSpend(jobId, claim.reservationId, pass.costUsd, pass.basis).catch(error =>
    logger.warn({ err: error, requestId: jobId }, "The summary line's hold could not be settled; it stays counted in full"));
  const endedAtMs = Date.now(), endedAtIso = new Date(endedAtMs).toISOString();
  if (pass.fields === null || pass.fields === undefined) {
    await endPass(ref, claim.token, { status: "failed", reason: failure ?? "no_answer", endedAtMs, endedAtIso });
    return null;
  }
  const check = jobSummaryCheck(pass.fields, text, now.known);
  // Refused by the code check: final for this text. Nothing of what the model returned is kept but the rule it broke (and,
  // for an action or item that is no label, that phrase: words of the text a company reads), for staff.
  if (!check.fields) {
    await endPass(ref, claim.token, { status: "refused", refusedBy: "check", check: { refusal: check.refusal, dropped: [] },
      endedAtMs, endedAtIso });
    return null;
  }
  // The check by a second small model (owner, 2026-12-01; `jobSummaryReview.ts`): the same text and the chips kept, read
  // again just before the call. Whatever stops it, the chips plain code kept stand.
  const reviewed = await reviewSummaryChips({ jobId, text, chips: check.fields, known: now.known, scriptedPick: Boolean(pickerOverride),
    stillCurrent: async () => {
      const again = await companyReadSentenceNow(jobId);
      return Boolean(again && again.text === text && !(await removedForSiteSentence(jobId, again.siteSentence)));
    } });
  const reviewedAtMs = Date.now(), reviewedAtIso = new Date(reviewedAtMs).toISOString();
  const kept = { check: { refusal: null, dropped: check.dropped }, review: reviewed.review, endedAtMs: reviewedAtMs, endedAtIso: reviewedAtIso };
  // Rejected by the reviewer (its action or item): final for this text, with the verdicts for staff.
  if (!reviewed.fields) { await endPass(ref, claim.token, { status: "refused", refusedBy: "review", ...kept }); return null; }
  return await endPass(ref, claim.token, { status: "done", fields: reviewed.fields, ...kept, reason: null }) ? reviewed.fields : null;
}

/* ------------------------------------------------------------------------------------------------- reading it */

/**
 * The summary line for `text`, which must be exactly what a deployment company reads of the job's sentence (the caller's
 * `sentence`), or null: none stored, refused, removed by the site (for this text, or for `siteSentence`, the site's own
 * sentence it was read from, F-6), the feature off, or a stored one the code check no longer keeps. With none stored
 * (and nothing final for the text), a pass is started in the background (`start`, the default); the next read shows its
 * result. Never throws.
 */
export async function readSummaryLine(jobId: string, text: string,
  options: { start?: boolean; known?: KnownSiteIdentity | null; siteSentence: string }): Promise<SummaryLineRead | null> {
  if (!db || !jobSummaryLineOn() || !JOB_ID.test(jobId) || !text.trim()) return null;
  const key = summaryLineKey(text);
  try {
    if (await removedForSiteSentence(jobId, options.siteSentence)) return null;
    const row = (await db.collection("inboundRequests").doc(jobId).collection(SUMMARY_LINE_COLLECTION).doc(key).get()).data();
    if (row?.status === "done") {
      const fields = checkJobSummaryFields(row.fields, text, options.known ?? null);
      return fields ? { fields, key } : null;
    }
    if (options.start !== false && !passWaits(row, Date.now())) void requestSummaryLine(jobId, text);
    return null;
  } catch (error) {
    logger.warn({ err: error, requestId: jobId }, "Could not read the job's summary line; the job shows the site's words only");
    return null;
  }
}

/**
 * The summary line of the sentence a company reads of this job now, for the job's one title for companies as the send
 * settles it (owner-approved 2026-11-30, X-10, C2-2; `companyJobTitle.ts`): the stored one, or a pass started now and waited for at most `waitMs`. Null when there is none (the
 * name check over the sentence has not succeeded, the feature is off, the site removed it, the pass refused or did not
 * answer in time). Never throws.
 */
/**
 * The site's words a new-job email and the daily digest carry (owner, 2026-12-02: "remove friction"): the description
 * exactly as a company reads it on the job's page now (`companyReadSentenceNow`: after the name check succeeded for that
 * exact text; none until it has, none for a job no company can see), and its summary line's chips when there are some,
 * read only (no pass is started here). Nothing else of the site. Never throws: any failure, and the email goes without them.
 */
export type NewJobEmailWords = { sentence: string | null; summary: JobSummaryFields | null };
export async function newJobEmailWords(jobId: string): Promise<NewJobEmailWords> {
  const none: NewJobEmailWords = { sentence: null, summary: null };
  if (!db || !JOB_ID.test(jobId)) return none;
  try {
    const now = await companyReadSentenceNow(jobId);
    if (!now) return none;
    const summary = jobSummaryLineOn()
      ? (await readSummaryLine(jobId, now.text, { start: false, known: now.known, siteSentence: now.siteSentence }))?.fields ?? null : null;
    return { sentence: now.text, summary };
  } catch (error) {
    logger.warn({ err: error, requestId: jobId }, "Could not read the job's words for its new-job email; it goes without them");
    return none;
  }
}

export async function summaryLineForNewJob(jobId: string, waitMs = 5_000): Promise<JobSummaryFields | null> {
  if (!db || !jobSummaryLineOn() || !JOB_ID.test(jobId)) return null;
  try {
    const now = await companyReadSentenceNow(jobId);
    if (!now) return null;
    const read = await readSummaryLine(jobId, now.text, { start: false, known: now.known, siteSentence: now.siteSentence });
    if (read) return read.fields;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = await Promise.race([requestSummaryLine(jobId, now.text),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), waitMs); timer.unref?.(); })]);
    if (timer) clearTimeout(timer);
    return waited ? checkJobSummaryFields(waited, now.text, now.known) : null;
  } catch (error) {
    logger.warn({ err: error, requestId: jobId }, "Could not read the job's summary line for its new-job email");
    return null;
  }
}

/**
 * The site's one press (owner link only; `POST /api/site-task-brief/:token/summary-line/remove`): the summary picked from
 * this exact text is removed for every reader at once and the removal is stored, so no new pass reads that text, and it
 * is stored against the site's own sentence too (F-6), so it holds however that sentence is screened later. A pass under
 * way for it ends without writing, and a title for companies settled from it is settled again (`companyJobTitle.ts`). Only
 * for the job's own current summary: the key of the text a company reads of the job
 * now (stress test I-11, owner-approved 2026-11-30: any 64-hex key wrote a record); any other key is `not_current` and
 * nothing is written. `unavailable` when there is no store or the key is not a digest.
 */
export async function removeSummaryLineBySite(jobId: string, key: string): Promise<"removed" | "not_current" | "unavailable"> {
  if (!db || !JOB_ID.test(jobId) || !SUMMARY_LINE_KEY.test(key)) return "unavailable";
  const now = await companyReadSentenceNow(jobId);
  if (!now || summaryLineKey(now.text) !== key) return "not_current";
  const atIso = new Date().toISOString();
  const removed = { schemaVersion: SUMMARY_LINE_SCHEMA, status: "removed_by_site", fields: null, removedAtIso: atIso, claimToken: null };
  const collection = db.collection("inboundRequests").doc(jobId).collection(SUMMARY_LINE_COLLECTION);
  await collection.doc(key).set(removed, { merge: true });
  // The site's own sentence too: the key was just checked to be the summary of what a company reads of it now.
  if (now.siteSentence?.trim())
    await collection.doc(summaryLineSiteSentenceKey(now.siteSentence)).set({ ...removed, kind: "site_sentence" }, { merge: true });
  // The job's title for companies, when it was settled from this summary, is settled again without it (C2-2;
  // `companyJobTitle.ts`): the brief's title once cleared, else the category title. Nothing is started or waited for.
  await import("./companyJobTitle").then(({ settleCompanyJobTitle }) => settleCompanyJobTitle(jobId, { waitMs: 0, replace: "summary" }));
  return "removed";
}

/** Tests only: every pass under way in this process, ended. */
export async function summaryLinePassesSettledForTests() {
  while (inFlight.size) await Promise.all([...inFlight.values()]);
}

/** Tests only: no pass under way, the picker and the reviewer back to the model. */
export function resetSummaryLineForTests() {
  inFlight.clear();
  pickerOverride = null;
  resetSummaryReviewForTests();
}
