/**
 * "Ask for a video" (owner, 2026-11-29; spec 12): on a described job (listed with no video, `describedJob.ts`), an
 * approved deployment company presses once to ask the site for a video.
 *
 * - One press per company: `inboundRequests/{job}/videoAsks/{companyId}` records when it asked; a second press writes
 *   nothing. The job counts its askers (`video_ask.askers`) for the site's page ("2 companies asked to see it.").
 * - The first ask on a job emails the site once (`site_video_asked`, "A company asked to see your job"): one line and the
 *   link that opens the add-video step. Never the company's name. Later asks only count.
 * - When a video arrives (the job is listed by the video rule: its company clip is stored), every company that asked is
 *   emailed once (`company_video_added`, "The site added a video"), and the job goes through today's video steps.
 *
 * Nothing in this file spends: no model pass, no grant, no Pipeline call. Each email is read again at dispatch
 * (`videoAskNoticeIsCurrent`): a site email goes only while the job is still a listed described job; a company email
 * only while the job is listed with its video and the company may still see jobs.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { CAPTURE_OUTBOX_COLLECTION, buildOutboxEntry } from "./captureOutbox";
import { captureUploadUrlFor } from "./captureUploadToken";
import { decryptFieldValue } from "./field-encryption";
import { finePrintLast, SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { companyJobUrl } from "./jobCompanies";
import { VIDEO_ASK_EMAIL, VIDEO_ADDED_EMAIL, VIDEO_ASK_NOT_SHARED, VIDEO_ASK_VIDEO_IN, type VIDEO_ASK_VIDEO_CODES } from "../../client/src/lib/videoAsk";
import { VIDEO_PREPARING } from "../../client/src/lib/companyJobPage";

export const VIDEO_ASKS_COLLECTION = "videoAsks";

/**
 * Whether a described job's video is saved (`savedWalkthrough`): until its sound-free clip is ready, companies read that
 * the video is being prepared, never that there is none (stress test lane D, finding D-9). False when it cannot be read.
 */
export async function describedVideoSaved(requestId: string, record: Record<string, any> | null | undefined): Promise<boolean> {
  const { savedWalkthrough, siteWalkthroughIdentity } = await import("./siteWalkthrough");
  return (await savedWalkthrough(siteWalkthroughIdentity(requestId, record ?? undefined)).catch(() => null))?.received === true;
}
/** On the job: the first ask, the count of companies that asked, and whether the "video added" emails are still owed. */
export const VIDEO_ASK_FIELD = "video_ask";
export const SITE_VIDEO_ASKED_KIND = "site_video_asked" as const;
export const COMPANY_VIDEO_ADDED_KIND = "company_video_added" as const;

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const COMPANY_ID = /^[a-f0-9]{64}$/;

export const siteVideoAskedKey = (jobId: string) => `${jobId}:${SITE_VIDEO_ASKED_KIND}`;
export const companyVideoAddedKey = (jobId: string, companyId: string) => `${jobId}:${COMPANY_VIDEO_ADDED_KIND}:${companyId}`;

/** The job's ask summary as stored, read defensively. */
export function videoAskSummaryOf(record: Record<string, any> | null | undefined): { askers: number; firstAskedAtIso: string | null;
  videoAddedNoticeOwed: boolean } {
  const raw = record?.[VIDEO_ASK_FIELD];
  const askers = Number.isInteger(raw?.askers) && raw.askers > 0 ? raw.askers : 0;
  return { askers, firstAskedAtIso: typeof raw?.first_asked_at_iso === "string" ? raw.first_asked_at_iso : null,
    videoAddedNoticeOwed: raw?.video_added_notice_owed === true };
}

/** The site's link that opens its job page on the add-video step. */
export const addVideoUrlFor = (jobId: string) => `${captureUploadUrlFor(jobId, "owner", { via: "email" })}?step=video`;

/** The site's one email, built from the job alone: never a company's name. */
export function siteVideoAskedEmail(jobId: string, to: string) {
  return { idempotencyKey: siteVideoAskedKey(jobId), requestId: jobId, kind: SITE_VIDEO_ASKED_KIND, to,
    subject: VIDEO_ASK_EMAIL.subject, replyTo: "hello@tryblueprint.io",
    body: finePrintLast(`${VIDEO_ASK_EMAIL.line}\n\n${SITE_PRIVATE_LINK_LINE}\n\n${VIDEO_ASK_EMAIL.button}:\n${addVideoUrlFor(jobId)}`) };
}

/**
 * One asking company's email once the video is in. `jobUrl` is the job's page with that company's one-use sign-in link
 * for it (`jobEmailUrl`, as the new-job email; G-6, owner, 2026-11-30), so a company opening it signed out is signed in
 * on the way.
 */
export function companyVideoAddedEmail(jobId: string, companyId: string, to: string, jobUrl: string) {
  return { idempotencyKey: companyVideoAddedKey(jobId, companyId), requestId: jobId, kind: COMPANY_VIDEO_ADDED_KIND, to,
    subject: VIDEO_ADDED_EMAIL.subject, replyTo: "hello@tryblueprint.io",
    body: finePrintLast(`${VIDEO_ADDED_EMAIL.line}\n\n${VIDEO_ADDED_EMAIL.button}:\n${jobUrl}`) };
}

export type AskForVideoResult =
  | { ok: true; already: boolean; askedAtIso: string; askers: number }
  | { ok: false; status: 409; error: string; code?: (typeof VIDEO_ASK_VIDEO_CODES)[number] };

/**
 * A company's press. The caller checked the company as the answer route does (approved, a deployment company, the
 * current Terms); the transaction reads the whole sharing rule again (`loadCompanyJobAccess`), so only a listed described
 * job takes an ask. The first ask on the job queues the site's one email in the same transaction.
 */
export async function askForVideo(input: { taskId: string; companyId: string; nowMs?: number }): Promise<AskForVideoResult> {
  if (!db) throw new Error("video_ask_store_unavailable");
  const store = db;
  const { taskId, companyId } = input;
  if (!ID.test(taskId) || !COMPANY_ID.test(companyId)) return { ok: false, status: 409, error: VIDEO_ASK_NOT_SHARED };
  const [{ loadCompanyJobAccess }, { companyMaySeeJobs }] = await Promise.all([import("./teamJobAccess"), import("./companyTerms")]);
  const atIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const jobRef = store.collection("inboundRequests").doc(taskId);
  const rowRef = jobRef.collection(VIDEO_ASKS_COLLECTION).doc(companyId);
  return store.runTransaction(async (tx): Promise<AskForVideoResult> => {
    const { record, access } = await loadCompanyJobAccess(taskId, undefined, tx);
    const company = (await tx.get(store.collection("robotTeamAccess").doc(companyId))).data();
    if (!record || !access.listed || !companyMaySeeJobs(company as never)) return { ok: false, status: 409, error: VIDEO_ASK_NOT_SHARED };
    // An older job listed as its card only (owner, 2026-12-02; `olderJobCard.ts`): its site never agreed to share footage,
    // so no company asks it for a video.
    if ("card" in access && access.card === true) return { ok: false, status: 409, error: VIDEO_ASK_NOT_SHARED };
    // A page opened before the site's video arrived (finding D-10): the video is in, or being prepared; nothing is written.
    if (!("described" in access && access.described)) return { ok: false, status: 409, error: VIDEO_ASK_VIDEO_IN, code: "video_in" };
    if (await describedVideoSaved(taskId, record)) return { ok: false, status: 409, error: VIDEO_PREPARING, code: "video_preparing" };
    const prior = (await tx.get(rowRef)).data();
    const summary = videoAskSummaryOf(record);
    if (prior && typeof prior.askedAtIso === "string") return { ok: true, already: true, askedAtIso: prior.askedAtIso, askers: summary.askers };
    // The site's address, read before any write, only for the first ask on the job.
    const first = summary.askers === 0;
    const to = first ? String(await decryptFieldValue(record.contact?.email ?? "").catch(() => "")).trim() : "";
    const siteRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(siteVideoAskedKey(taskId));
    const siteRow = first ? await tx.get(siteRef) : null;
    tx.create(rowRef, { schemaVersion: 1, companyId, askedAtIso: atIso });
    tx.set(jobRef, { [VIDEO_ASK_FIELD]: { askers: summary.askers + 1, first_asked_at_iso: summary.firstAskedAtIso ?? atIso,
      video_added_notice_owed: true } }, { merge: true });
    if (first && siteRow && !siteRow.exists && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))
      tx.create(siteRef, buildOutboxEntry(siteVideoAskedEmail(taskId, to)));
    return { ok: true, already: false, askedAtIso: atIso, askers: summary.askers + 1 };
  }).catch(async (error): Promise<AskForVideoResult> => {
    // Two presses at once by one company (two tabs, a double click) while other companies ask too: this press's
    // transaction may lose to the other's (contention, or a create of the row the other wrote). The ask the other
    // recorded stands, so this press answers as already asked, never "could not be saved" (stress test lane G, G-12).
    const prior = (await rowRef.get().catch(() => null))?.data();
    if (typeof prior?.askedAtIso !== "string") throw error;
    const askers = videoAskSummaryOf((await jobRef.get().catch(() => null))?.data()).askers;
    return { ok: true, already: true, askedAtIso: prior.askedAtIso, askers };
  });
}

/**
 * Once the job has its video (listed by the video rule, not the described one), every company that asked is emailed
 * once, and the job stops owing them. Idempotent: each email's id names the job and the company. Never throws.
 */
export async function notifyVideoAskersIfVideoIn(requestId: string): Promise<{ queued: number }> {
  if (!db || !ID.test(requestId)) return { queued: 0 };
  const store = db;
  try {
    const { loadCompanyJobAccess } = await import("./teamJobAccess");
    const { record, access } = await loadCompanyJobAccess(requestId);
    if (!record || !videoAskSummaryOf(record).videoAddedNoticeOwed) return { queued: 0 };
    if (!access.listed || ("described" in access && access.described)) return { queued: 0 };
    const [{ companyMaySeeJobs }, { jobEmailUrl }] = await Promise.all([import("./companyTerms"), import("./jobAutoSend")]);
    const asks = await store.collection("inboundRequests").doc(requestId).collection(VIDEO_ASKS_COLLECTION).limit(500).get();
    let queued = 0;
    for (const ask of asks.docs) {
      if (!COMPANY_ID.test(ask.id)) continue;
      const company = (await store.collection("robotTeamAccess").doc(ask.id).get()).data();
      const email = String(company?.email ?? "").trim().toLowerCase();
      if (!companyMaySeeJobs(company as never) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(companyVideoAddedKey(requestId, ask.id));
      const jobUrl = jobEmailUrl(companyJobUrl(requestId), requestId, { id: ask.id, email,
        revision: typeof company?.decidedAtIso === "string" ? company.decidedAtIso : null });
      try { await ref.create(buildOutboxEntry(companyVideoAddedEmail(requestId, ask.id, email, jobUrl))); queued += 1; }
      catch (error) { if ((error as { code?: unknown })?.code !== 6) throw error; }
    }
    await store.collection("inboundRequests").doc(requestId).set({ [VIDEO_ASK_FIELD]: { video_added_notice_owed: false } }, { merge: true });
    return { queued };
  } catch (error) {
    logger.warn({ error, requestId }, "The video-added emails were not queued; the sweep tries again");
    return { queued: 0 };
  }
}

/**
 * Where the next sweep pass starts. A job stays owed for as long as its site adds no video, which may be for ever (a
 * video is optional), so each pass goes on from where the last one stopped: the first page of jobs still waiting cannot
 * hold back a later job whose video is in. Null: from the beginning (the end of the backlog was reached, or a restart).
 */
let sweepAfterJobId: string | null = null;
/** For tests: the next pass starts from the beginning. */
export function resetVideoAddedSweepForTests() { sweepAfterJobId = null; }

/**
 * The worker's pass: jobs that still owe their askers the "video added" email, a page at a time, each pass going on
 * from the last (`sweepAfterJobId`) until the backlog's end, then round again.
 */
export async function sweepVideoAddedNotices(limit = 20): Promise<number> {
  if (!db) return 0;
  let query = db.collection("inboundRequests").where(`${VIDEO_ASK_FIELD}.video_added_notice_owed`, "==", true)
    .orderBy("__name__").limit(limit);
  if (sweepAfterJobId) query = query.startAfter(sweepAfterJobId);
  const owed = await query.get();
  sweepAfterJobId = owed.docs.length < limit ? null : owed.docs[owed.docs.length - 1].id;
  let queued = 0;
  for (const doc of owed.docs) queued += (await notifyVideoAskersIfVideoIn(doc.id)).queued;
  return queued;
}

/**
 * Whether the job's video is saved, as every job page reads it (`savedWalkthrough`). The site's "A company asked to see
 * your job" asks for a video, so once one is saved its reason is gone, even while the company clip is still being made
 * and companies still read a described job. False when it cannot be read: the email then goes, as it would have.
 */
export async function siteVideoSaved(requestId: string): Promise<boolean> {
  if (!db || !ID.test(requestId)) return false;
  try {
    const { savedWalkthrough, siteWalkthroughIdentity } = await import("./siteWalkthrough");
    const record = (await db.collection("inboundRequests").doc(requestId).get()).data();
    return (await savedWalkthrough(siteWalkthroughIdentity(requestId, record)))?.received === true;
  } catch {
    return false;
  }
}

/**
 * At dispatch: a site's email only while its job is a listed described job (and its video is not saved yet: the outbox
 * reads `siteVideoSaved` before this, outside its transaction); a company's only once the video is in.
 */
export async function videoAskNoticeIsCurrent(entry: { kind: string; requestId: string; idempotencyKey?: string },
  tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== SITE_VIDEO_ASKED_KIND && entry.kind !== COMPANY_VIDEO_ADDED_KIND) return true;
  if (!db) return false;
  const { loadCompanyJobAccess } = await import("./teamJobAccess");
  const { access } = await loadCompanyJobAccess(entry.requestId, undefined, tx);
  const described = access.listed && "described" in access && access.described === true;
  if (entry.kind === SITE_VIDEO_ASKED_KIND) return described && !("card" in access && access.card === true);
  if (!access.listed || described) return false;
  const companyId = String(entry.idempotencyKey ?? "").split(":").pop() ?? "";
  if (!COMPANY_ID.test(companyId)) return false;
  const ref = db.collection("robotTeamAccess").doc(companyId);
  const company = (tx ? await tx.get(ref) : await ref.get()).data();
  const { companyMaySeeJobs } = await import("./companyTerms");
  return companyMaySeeJobs(company as never);
}
