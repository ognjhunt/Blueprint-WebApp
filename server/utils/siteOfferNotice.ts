/**
 * "A deployment offer fits your job" (Part 2, owner 2026-11-28). A site hears from Blueprint rarely and only about
 * something it can act on (`taskLifecycleNotifications.ts`): so ONE email per job, ever, the first time at least one
 * deployment offer fits it and the site has not already acted on offers. It names no company, holds no figure and no
 * count (a count can be stale by the time it is read). After it, a company that wants the site's attention sends its
 * offer (`sendPilotOffer`), which emails the site as any application does.
 *
 * - Queued: `queueSiteOfferNotice(jobId)`, one transaction: the outbox row (id `site_offers_fit:{jobId}`, so it can exist
 *   once) and the job's marker `site_offer_notice = { schemaVersion: 1, queuedAtIso }`, only when all hold: no marker yet;
 *   the job is listed (`loadCompanyJobAccess`), not an internal test job, not withdrawn and its consent not revoked; the
 *   job has no `pilotRequests` doc and no standing introduction; at least one published offer of a company that may offer
 *   fits it on paper, shown-name rule included (the test `pilotOffersForSite` applies); the site has a usable,
 *   unsuppressed email. Otherwise nothing is written, so a later pass can still send it.
 * - Triggers: right after a job is first sent to companies (`sendJobToApprovedCompanies`); and a company publishing or
 *   changing a published offer sets `automationState/siteOfferNotices.dueAtIso` (`savePilotOffer`), which the automatic-send
 *   worker's sweep (`sweepSiteOfferNotices`) answers by walking the shared jobs one page a pass with a stored cursor. The
 *   walk also runs when the last full walk ended more than six hours ago. Idle, a pass costs one read.
 * - Sent: the outbox re-checks at dispatch (`siteOfferNoticeIsCurrent`) that all of it is still true, and that the site has
 *   not opened its job page since the fit was found (owner-approved 2026-11-30, finding X-4): the page lists the offers that
 *   fit, so an email saying so would tell the site what it already saw. The site's page read records the first such view on
 *   the marker (`seenAtIso`, `recordSiteOfferNoticeSeen`), and the row waits `SITE_OFFER_NOTICE_HOLD_MS` before its first
 *   try, so a page already open (it reads its status every few seconds) is seen first.
 *
 * The email is built as the reply reminder's is (`siteReplyReminders.ts`): the job's private owner link, the same
 * from/reply identity, the site's own address from its record.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { isInternalTestJob } from "./internalTestJob";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
import { companyMayOffer, offerCompanyShownToSite, PILOT_OFFERS_COLLECTION, PILOT_REQUESTS_COLLECTION, pilotFitJobOf }
  from "./pilotOffers";
import { pilotOfferFit } from "../../client/src/lib/pilotOfferFit";
import { sanitizePilotOfferBody } from "../../client/src/lib/pilotOffers";
import { SITE_OFFERS_SECTION, toSection } from "../../client/src/lib/jobPageSections";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";

export const SITE_OFFER_NOTICE_KIND = "site_offers_fit" as const;
export const siteOfferNoticeKey = (jobId: string) => `${SITE_OFFER_NOTICE_KIND}:${jobId}`;
export const SITE_OFFER_NOTICE_FIELD = "site_offer_notice";
/** The sweep's state: when an offer changed (`dueAtIso`), where the walk stands, and when the last full walk ended. */
export const SITE_OFFER_NOTICES_DOC = "automationState/siteOfferNotices";
/** How long the notice waits before its first try: a job page already open reads its status first (X-4). */
export const SITE_OFFER_NOTICE_HOLD_MS = 2 * 60 * 1000;
/** A full walk also runs this long after the last one ended, for a job that became listed with no send to trigger it. */
export const SITE_OFFER_WALK_EVERY_MS = 6 * 60 * 60 * 1000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Far above any real count of published offers; a single-field query, no extra index. */
const OFFER_READ_LIMIT = 2000;
type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/** The email's words: no company's name, no figure, no count; the private link, as the reply reminder gives it. */
export function siteOfferNoticeCopy(url: string): { subject: string; body: string } {
  return { subject: "A deployment offer fits your job",
    body: "At least one deployment company we approved has an offer for a job like yours. The match is on paper. "
      + "See its terms and ask for it on your job page."
      + `\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen your job:\n${url}` };
}

/**
 * Everything the notice needs to be true, read inside `tx` (reads only): the job listed and not withdrawn, not a test
 * job, nothing yet passed on offers, one offer that fits, and the site's own usable, unsuppressed address. The address,
 * or null with the reason.
 */
async function noticeHolds(tx: Tx, jobId: string): Promise<{ ok: true; to: string; record: Data } | { ok: false; reason: string }> {
  const store = db!;
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const stored = (await tx.get(jobRef)).data() ?? null;
  if (!stored) return { ok: false, reason: "not_found" };
  if (isInternalTestJob(stored)) return { ok: false, reason: "internal_test_job" };
  const { projectWebsiteCaptureRights } = await import("./websiteCaptureRights");
  if (projectWebsiteCaptureRights(stored).consent_revoked || stored.capture_withdrawal) return { ok: false, reason: "withdrawn" };
  const { record, access } = await loadCompanyJobAccess(jobId, stored, tx);
  if (!record || !access.listed) return { ok: false, reason: "not_listed" };
  // The site already acted on offers, or met a company: it needs no word from us about offers.
  const [requests, introductions] = [await tx.get(jobRef.collection(PILOT_REQUESTS_COLLECTION).limit(1)),
    await tx.get(jobRef.collection("introductions").limit(OFFER_READ_LIMIT))];
  if (!requests.empty) return { ok: false, reason: "offers_acted_on" };
  if (introductions.docs.some(doc => typeof doc.data()?.cancelledAtIso !== "string")) return { ok: false, reason: "introduced" };
  const published = await tx.get(store.collection(PILOT_OFFERS_COLLECTION).where("published", "==", true).limit(OFFER_READ_LIMIT));
  const fitJob = await pilotFitJobOf(record, access.details.taskFamily);
  let fits = false;
  for (const doc of [...published.docs].sort((a, b) => a.id.localeCompare(b.id))) {
    const offer = sanitizePilotOfferBody(doc.data());
    if (!offer || !pilotOfferFit(offer, fitJob).fits) continue;
    const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(doc.id))).data();
    if (companyMayOffer(doc.id, company) && offerCompanyShownToSite(company)) { fits = true; break; }
  }
  if (!fits) return { ok: false, reason: "no_offer_fits" };
  const { decryptFieldValue } = await import("./field-encryption");
  const to = String(await decryptFieldValue(record.contact?.email ?? "")).trim().toLowerCase();
  if (!EMAIL.test(to)) return { ok: false, reason: "no_site_email" };
  const blocked = (await tx.get(store.collection("email_suppressions").doc(to))).data();
  if (blocked?.global_suppressed === true || (Array.isArray(blocked?.suppressed_scopes) && blocked.suppressed_scopes.includes("all")))
    return { ok: false, reason: "suppressed" };
  return { ok: true, to, record };
}

export type SiteOfferNoticeResult = { queued: true; queuedAtIso: string } | { queued: false; reason: string };

/** Queue the job's one notice, when all of it holds (see the header). Idempotent: the marker and the row's id say once. */
export async function queueSiteOfferNotice(jobId: string, now: () => Date = () => new Date()): Promise<SiteOfferNoticeResult> {
  if (!db) return { queued: false, reason: "store_unavailable" };
  const store = db;
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(siteOfferNoticeKey(jobId));
  return store.runTransaction(async (tx): Promise<SiteOfferNoticeResult> => {
    const marker = (await tx.get(jobRef)).data()?.[SITE_OFFER_NOTICE_FIELD];
    if (marker) return { queued: false, reason: "already_queued" };
    if ((await tx.get(outboxRef)).exists) return { queued: false, reason: "already_queued" };
    const holds = await noticeHolds(tx, jobId);
    if (!holds.ok) return { queued: false, reason: holds.reason };
    // To the offers that fit (`#offers`; owner, 2026-11-30; X-8).
    const { subject, body } = siteOfferNoticeCopy(toSection(captureUploadUrlFor(jobId, "owner", { via: "email" }), SITE_OFFERS_SECTION));
    const queuedAtIso = now().toISOString();
    // Its text twin, to a site whose texts are on (owner, 2026-11-28; `textOutbox.ts`). Read before any write.
    const { planTextAlert } = await import("./textOutbox");
    const text = await planTextAlert(tx, { kind: "site_offer_fits", requestId: jobId, recipientId: jobId,
      recipientRecord: holds.record, emailKey: outboxRef.id });
    tx.create(outboxRef, { ...buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: jobId, kind: SITE_OFFER_NOTICE_KIND,
      to: holds.to, subject, body }), nextAttemptAtMs: Date.parse(queuedAtIso) + SITE_OFFER_NOTICE_HOLD_MS });
    text?.();
    tx.set(jobRef, { [SITE_OFFER_NOTICE_FIELD]: { schemaVersion: 1, queuedAtIso } }, { merge: true });
    return { queued: true, queuedAtIso };
  });
}

/** Best effort, for a caller at a moment an offer may first fit a job: never throws, and never in a preview. */
export async function queueSiteOfferNoticeSoon(jobId: string): Promise<SiteOfferNoticeResult | null> {
  // A pull request preview shares the production store and must never send anything.
  if (isPullRequestPreview()) return null;
  try { return await queueSiteOfferNotice(jobId); }
  catch (error) {
    logger.warn({ error, requestId: jobId }, "The offer-fits notice was not queued; the sweep will try again");
    return null;
  }
}

/** Written by `savePilotOffer` in its own transaction when an offer is published or changed while published. */
export function markSiteOfferNoticesDue(tx: Tx, atIso: string) {
  if (!db) return;
  tx.set(db.doc(SITE_OFFER_NOTICES_DOC), { dueAtIso: atIso }, { merge: true });
}

/**
 * One sweep pass (the automatic-send worker, beside `sweepSimulationReadyNotices`). When an offer changed (`dueAtIso`),
 * a walk is under way, or the last full walk ended more than six hours ago: one page of jobs shared under the current
 * listing record, after the stored cursor, skipping jobs that carry the marker. When the walk wraps, `dueAtIso` is
 * cleared unless a newer one was set meanwhile, and the end is recorded. Otherwise the pass costs one read.
 */
export async function sweepSiteOfferNotices(pageSize = 100, now: () => Date = () => new Date()):
  Promise<{ walked: boolean; examined: number; queued: number; wrapped: boolean }> {
  const summary = { walked: false, examined: 0, queued: 0, wrapped: false };
  if (!db || isPullRequestPreview()) return summary;
  const store = db;
  const stateRef = store.doc(SITE_OFFER_NOTICES_DOC);
  const sweep = (await stateRef.get()).data() ?? {};
  const after = typeof sweep.after === "string" && sweep.after ? sweep.after : null;
  const endedMs = Date.parse(String(sweep.lastWalkEndedAtIso ?? ""));
  const stale = !Number.isFinite(endedMs) || now().getTime() - endedMs > SITE_OFFER_WALK_EVERY_MS;
  if (!sweep.dueAtIso && !after && !stale) return summary;
  summary.walked = true;
  // A walk that starts now answers every offer change made before it.
  const walkStartedAtIso = after && typeof sweep.walkStartedAtIso === "string" ? sweep.walkStartedAtIso : now().toISOString();
  let query = store.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).orderBy("__name__").limit(pageSize);
  if (after) query = query.startAfter(after);
  const snapshot = await query.get();
  const wrapped = snapshot.docs.length < pageSize;
  for (const doc of snapshot.docs) {
    if (doc.data()?.[SITE_OFFER_NOTICE_FIELD]) continue;
    summary.examined += 1;
    const result = await queueSiteOfferNoticeSoon(doc.id);
    if (result?.queued) summary.queued += 1;
  }
  summary.wrapped = wrapped;
  await store.runTransaction(async tx => {
    const current = (await tx.get(stateRef)).data() ?? {};
    const atIso = now().toISOString();
    if (!wrapped) {
      tx.set(stateRef, { ...current, after: snapshot.docs[snapshot.docs.length - 1].id, walkStartedAtIso, updatedAtIso: atIso });
      return;
    }
    // An offer changed after this walk began: its jobs are walked again on the next pass.
    const newer = typeof current.dueAtIso === "string" && current.dueAtIso > walkStartedAtIso;
    const { dueAtIso: _done, after: _after, walkStartedAtIso: _started, ...rest } = current;
    tx.set(stateRef, { ...rest, ...(newer ? { dueAtIso: current.dueAtIso } : {}), after: null, lastWalkEndedAtIso: atIso,
      updatedAtIso: atIso });
  });
  return summary;
}

/**
 * The outbox's check before it sends one (every other kind passes): the row's id names this job, the job is still listed
 * and not withdrawn, an offer still fits, the site still has not asked for or been sent one and has met no company, and
 * the address is still the site's own and not suppressed. Reads only.
 */
export async function siteOfferNoticeIsCurrent(entry: { kind: string; requestId: string; to: string; idempotencyKey?: string },
  tx: Tx): Promise<boolean> {
  if (entry.kind !== SITE_OFFER_NOTICE_KIND) return true;
  if (!db || !entry.requestId || entry.idempotencyKey !== siteOfferNoticeKey(entry.requestId)) return false;
  const holds = await noticeHolds(tx, entry.requestId);
  // The site opened its job page after the fit was found: it has seen the offers (X-4).
  return holds.ok && holds.to === String(entry.to ?? "").trim().toLowerCase() && !siteSawOffers(holds.record[SITE_OFFER_NOTICE_FIELD]);
}

/** The marker says the site opened its job page at or after the fit was found. */
function siteSawOffers(marker: unknown): boolean {
  const { queuedAtIso, seenAtIso } = (marker && typeof marker === "object" ? marker : {}) as { queuedAtIso?: unknown; seenAtIso?: unknown };
  return typeof queuedAtIso === "string" && typeof seenAtIso === "string" && seenAtIso >= queuedAtIso;
}

/**
 * The site's own job page read (its owner link, `GET /api/site-task-brief/:token/status`): when the job's offer-fits notice
 * is queued and the page was not read since, records the first read after it (`seenAtIso` on the marker), once. `record`
 * is the job as the read loaded it. Best effort: never throws, and writes nothing in a preview.
 */
export async function recordSiteOfferNoticeSeen(jobId: string, record: Data | null | undefined, now: () => Date = () => new Date()):
  Promise<boolean> {
  const marker = record?.[SITE_OFFER_NOTICE_FIELD];
  if (!db || isPullRequestPreview() || !marker || typeof marker.queuedAtIso !== "string" || siteSawOffers(marker)) return false;
  try {
    await db.collection("inboundRequests").doc(jobId).set({ [SITE_OFFER_NOTICE_FIELD]: { seenAtIso: now().toISOString() } }, { merge: true });
    return true;
  } catch (error) {
    logger.warn({ error, requestId: jobId }, "Could not record that the site saw its offers");
    return false;
  }
}
