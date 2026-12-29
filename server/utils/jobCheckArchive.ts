import { randomUUID } from "node:crypto";
import { FieldPath } from "firebase-admin/firestore";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { ADVICE_VERSION, checkSources, detailedJob, reviewBudgetMs, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { CHECK_AD_NOTICE, numericAd, testCampaign } from "../../client/src/lib/paidSource";
import { DAY } from "../../client/src/lib/reportWindow";
import type { checkAttribution } from "./measurement";
import { logger } from "../logger";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { trackBackgroundWork } from "./gracefulShutdown";
import { jobCheckLifetime as lifetime, jobLinkCollection, originalRecipient, resolveJobEmailLink } from "./jobEmailLinks";
import { jobCheckVideoReading, videoUsageCollection } from "./jobCheckVideo";
import { reviewModel, type ReviewFlag, type ReviewTelemetry, type reviewFailure } from "./jobAdvice";

// Separate from privateTaskUpdates. The optional lookup key identifies an
// invitation, never a verified submitter. Text and financial amounts stay sealed.
const collection = "privateJobChecks";
const adLinks = "privateJobCheckAds";
const adLifetime = 30 * DAY;
const records = () => {
  if (!dbAdmin) throw new Error("Check archive unavailable");
  return dbAdmin.collection(collection);
};
type Result = { advice: JobAdvice } | { failure: ReturnType<typeof reviewFailure> };
const warning = (phase: "start" | "finish" | "cleanup" | "link") =>
  logger.warn({ event: "job_check_archive_failed", phase }, "Private job check storage unavailable");

// Start in parallel with the model. Keep the accepted task on abandonment or a process
// restart. An initial write failure gets another chance with the complete record.
/**
 * `video` is the id of a video whose reading this check used (`jobCheckVideo.ts`); the reading itself stays with the video.
 * `notice` is the version of the notice the person pressed under, which the record keeps (none is shown now: `ADVICE_VERSION`).
 */
export function beginJobCheck(task: string, source: string | undefined, emailLink?: string, video?: string, notice: string = ADVICE_VERSION, attributionSource?: ReturnType<typeof checkAttribution>) {
  const id = randomUUID();
  const path = collection + "/" + id;
  const startedAt = Date.now();
  const start = performance.now();
  const sha = process.env.RENDER_GIT_COMMIT;
  const base = {
    schemaVersion: 1, notice, startedAt, expires_at: new Date(startedAt + lifetime),
    source: checkSources.find(s => s === source) ?? "unknown",
    characters: task.length, words: task.split(/\s+/).length, detailed: detailedJob(task),
    model: reviewModel.model, effort: reviewModel.reasoning.effort, budgetMs: reviewBudgetMs(task),
    revision: sha && /^[a-f0-9]{40}$/.test(sha) ? sha : null,
    ...(video ? { video } : {}),
    ...(attributionSource?.internalTest ? { internalTest: true } : {}),
  };
  // A short-lived side record keeps the ad off the year-long check. A failed
  // analytics write must never prevent the encrypted check from being saved.
  if (attributionSource?.ad && dbAdmin) {
    const data = { ad: attributionSource.ad, notice: attributionSource.notice, expires_at: new Date(startedAt + adLifetime) };
    const writeLink = async () => dbAdmin!.collection(adLinks).doc(id).set(data);
    void trackBackgroundWork(writeLink().catch(writeLink).catch(() => warning("link")));
  }
  const flags = new Set<ReviewFlag>();
  const telemetry: ReviewTelemetry = {};
  const attribution = resolveJobEmailLink(emailLink).catch(() => { warning("link"); return {}; });
  const sealTask = () => encryptBoundFieldValue(task, path + "/task");
  const initial = trackBackgroundWork((async () => {
    const sealedTask = await sealTask();
    await records().doc(id).create({ ...base, sealedTask, status: "pending" });
    return true;
  })().catch(() => { warning("start"); return false; }));

  function finish(result: Result) {
    const durationMs = Math.round(performance.now() - start);
    const summary = {
      durationMs, completedAt: Date.now(), overTenSeconds: durationMs >= 10_000,
      flags: [...flags], ...telemetry,
    };
    async function save() {
      const created = await initial;
      const ref = records().doc(id);
      const outcome = "failure" in result
        ? { status: "failed", ...result.failure }
        : await completed(result.advice, path);
      const data = { ...summary, ...outcome, ...await attribution };
      if (created) await ref.update(data);
      else await ref.set({ ...base, ...data, sealedTask: await sealTask() });
    }
    // Reuse this attempt's ID if sealing or the final write fails transiently.
    // Retrying an update cannot recreate a record deleted by staff.
    return trackBackgroundWork(save().catch(save).catch(() => warning("finish")));
  }
  return { id, flags, telemetry, finish };
}

async function completed(a: JobAdvice, path: string) {
  return {
    status: "completed", kind: a.kind ?? null, state: a.siteState ?? null, goal: a.goal ?? null,
    uncertain: !!a.uncertain, related: !!a.related, hasQuestion: !!a.question, hasDemo: !!a.demoId,
    hasWorkflow: !!a.workflow?.length, hasCapacity: !!a.capacity, hasOutlook: !!a.outlook,
    hasWage: a.basis?.pay != null, hasServiceLimit: !!a.basis?.maximum, hasSetupLimit: a.basis?.setupMaximum != null,
    hasBaseline: !!a.baseline, hasTarget: !!a.target, metricCount: a.metrics?.length ?? 0,
    sealedAdvice: await encryptBoundFieldValue(JSON.stringify(a), path + "/advice"),
  };
}

// The caller supplies timestamps from the archive, never from request parameters.
// Bound every batch and enforce expiry independently of the cleanup worker.
export async function checkAds(checks: { id: string; startedAt: number }[], now = Date.now()) {
  const ids = checks.filter(c => c.startedAt > now - adLifetime && c.startedAt <= now).map(c => c.id);
  const ads = new Map<string, string>();
  if (!dbAdmin || !ids.length) return ads;
  const links = dbAdmin.collection(adLinks);
  for (let start = 0; start < ids.length; start += 250) {
    const docs = await dbAdmin.getAll(...ids.slice(start, start + 250).map(id => links.doc(id)));
    for (const doc of docs) {
      const link = doc.data();
      if (link?.notice === CHECK_AD_NOTICE && typeof link.ad === "string" && numericAd.test(link.ad) && !testCampaign(link))
        ads.set(doc.id, link.ad);
    }
  }
  return ads;
}

type Cursor = { id: string; startedAt: number };

// List only summary fields. Decrypt a single check only after a verified staff
// member asks to inspect it. Equal timestamps are ordered by the random ID.
export async function listJobChecks(cursor?: Cursor) {
  const limit = 25;
  let query = records().where("startedAt", ">", Date.now() - lifetime).orderBy("startedAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (cursor) query = query.startAfter(cursor.startedAt, cursor.id);
  const fields = ["startedAt", "status", "reason", "source", "durationMs", "characters", "kind", "goal", "state", "flags", "viaEmail", "video", "internalTest"];
  const { docs } = await query.select(...fields).limit(limit + 1).get();
  const page = docs.slice(0, limit);
  const ads = await checkAds(page.map(doc => ({ id: doc.id, startedAt: doc.data().startedAt })))
    .catch(() => { warning("link"); return null; });
  const rows = page.map(doc => {
    const data = doc.data();
    return { id: doc.id, ...(ads?.has(doc.id) ? { ad: ads.get(doc.id) } : {}), ...Object.fromEntries(fields.map(key => [key, data[key]])) };
  });
  const last = docs[limit - 1];
  return { rows, ...(ads === null ? { attributionUnavailable: true } : {}), next: docs.length > limit ? { startedAt: last.data().startedAt, id: last.id } : null };
}

// A reversible staff classification. Never recreate a missing or deleted check.
export async function markCheckTest(id: string, internalTest: boolean) {
  const ref = records().doc(id);
  const row = (await ref.get()).data();
  if (!row || !(row.startedAt > Date.now() - lifetime)) return false;
  await ref.update({ internalTest });
  return true;
}

export async function readJobCheck(id: string) {
  const row = (await records().doc(id).get()).data();
  if (!row || !(row.startedAt > Date.now() - lifetime)) return null;
  const { sealedTask, sealedAdvice, emailRef, expires_at, ...metadata } = row;
  const path = collection + "/" + id;
  const task = await decryptBoundFieldValue(sealedTask, path + "/task");
  const advice = sealedAdvice ? JSON.parse(await decryptBoundFieldValue(sealedAdvice, path + "/advice")) : null;
  const outreach = emailRef ? await originalRecipient(emailRef).catch(() => { warning("link"); return null; }) : null;
  // What the check was told the video shows, when it used one and the video is still kept.
  const video = typeof row.video === "string" ? await jobCheckVideoReading(row.video).catch(() => null) : null;
  return { id, task, advice, outreach, video, metadata: { ...metadata, expiresAt: row.startedAt + lifetime } };
}

// Fixed expiry, independent of signup, retry and staff reads. No TTL configuration
// required. IDs are never reused. Reads reject expired rows even if cleanup is late.
export async function purgeJobChecks() {
  await Promise.all([collection, jobLinkCollection, adLinks, videoUsageCollection].map(async name => {
    try {
      if (!dbAdmin) throw new Error("Storage unavailable");
      const expired = await dbAdmin.collection(name).where("expires_at", "<=", new Date()).select().limit(400).get();
      if (expired.empty) return;
      const batch = dbAdmin.batch();
      for (const row of expired.docs) batch.delete(row.ref);
      await batch.commit();
    } catch { warning("cleanup"); }
  }));
}
