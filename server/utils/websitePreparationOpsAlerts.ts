/**
 * Beta journey L3/L6: notify operators when website preparation goes quiet or
 * ends. Claims expire; only a confirmed transport acknowledgement closes work.
 * Existing monitor scheduling, recipients and send controls remain unchanged.
 */
import { randomUUID } from "node:crypto";
import { dbAdmin, storageAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { automationBatch } from "./automationBatch";
import { backfillDuePage, stampDueIfMissing, UNPUBLISHED_VIDEO_DUE_FIELD, UNPUBLISHED_VIDEO_SINCE_FIELD } from "./dueSweep";
import { sendEmail } from "./email";
import { appBaseUrl, opsNoticeRecipient } from "./intakeOpsNotice";
import { sendRateLimitedOpsAlert } from "./opsProcessAlerts";
import { SCENE_INTAKE_COLLECTION } from "./taskEvaluationSceneIntake";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { projectWebsiteSceneProgression } from "./websiteSceneProgression";
import { SCREENING_HOLD_RUN_KIND } from "./betaPolicyScreeningHold";
import { currentOwnerSuccessHold, OWNER_SUCCESS_HOLD_FIELD, OWNER_SUCCESS_HOLD_REASON_TEXT } from "./websiteOwnerSuccessConfirmation";
import { firstStatusAlertMs, isWebsitePreparationCapture, parseWebsitePreparationWatch, stuckAlertMs,
  websitePreparationAlertDeliverySchema, WEBSITE_PREPARATION_WATCH_DUE_FIELD, WEBSITE_PREPARATION_WATCH_FIELD,
  type WebsitePreparationAlertDelivery, type WebsitePreparationWatch } from "./websitePreparationWatch";

const SESSIONS = "captureUploadSessions";
const INTAKE_ALERT_COLLECTION = "opsWebsiteSceneIntakeAlerts";
const OWNER_HOLD_ALERT_COLLECTION = "opsOwnerSuccessHoldAlerts";
const EVALUATION_ALERT_COLLECTION = "opsWebsiteEvaluationHoldAlerts";
const POLICY_RUNS = "taskEvaluationPolicyRuns";
const UNPUBLISHED_ALERT_COLLECTION = "opsUnpublishedVideoAlerts";
const UNPUBLISHED_ALERT_MS = 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/**
 * Scene-stage holds that are ours to look at: held on our side, a failed scene
 * check, or stopped at the account's monthly spend limit. Only stored hold
 * records (`betaPolicyScreeningHold`) are read; campaign records of the retired
 * early trial are not.
 */
const ALERT_HOLD_OUTCOMES = ["held_setup", "held_scene_check", "awaiting_spend_approval"];
const HELD_RECORD = (data: any) => data?.run_kind === SCREENING_HOLD_RUN_KIND && data?.state === "blocked"
  && data?.cancellationRequested !== true;
const LEASE_MS = 5 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;
const MAX_RETRY_MS = 6 * 60 * 60 * 1000;
const TRANSPORT_TIMEOUT_MS = 20_000;

type Doc = { id: string; ref?: unknown; data: () => Record<string, any> | undefined };
type Store = {
  collection: (name: string) => {
    where: (field: string, op: FirebaseFirestore.WhereFilterOp, value: unknown) => {
      limit: (n: number) => { get: () => Promise<{ docs: Doc[] }> };
    };
    doc: (id: string) => any;
  };
  runTransaction: <T>(action: (tx: any) => Promise<T>) => Promise<T>;
};
type AlertDeps = {
  store?: Store | null;
  now?: () => number;
  limit?: number;
  alert?: (key: string, message: string) => Promise<unknown>;
  email?: typeof sendEmail;
};
type Action = "check" | "email_started" | "delivered_slack" | "delivered_email"
  | "retry" | "retry_email_not_sent" | "retry_email_unknown";
type ClaimedAlert = { id: string; line: string; update: (action: Action) => Promise<boolean> };

function describe(watch: WebsitePreparationWatch): string {
  if (watch.kind === "awaiting_first_status") return `no preparation status since its upload was recorded at ${watch.since_iso}`;
  if (watch.kind === "ended") return `preparation ended for good (${watch.terminal_reason ?? "no reason given"}); review the site's next step`;
  return `preparation ${watch.state ?? "unknown"} unchanged since ${watch.since_iso}`;
}

function pendingDelivery(legacyAlertedAt: unknown = null): WebsitePreparationAlertDelivery {
  const legacy = typeof legacyAlertedAt === "string" ? legacyAlertedAt : null;
  return { schema_version: "website_preparation_ops_delivery.v1", state: "pending", attempts: 0,
    lease_id: null, lease_until_ms: null, email_state: legacy ? "unknown" : "not_started",
    acknowledged_at_iso: null, last_error: legacy ? "legacy_delivery_unverified" : null, legacy_alerted_at_iso: legacy };
}

function claimDelivery(previous: WebsitePreparationAlertDelivery | null | undefined, nowMs: number,
  leaseId: string): WebsitePreparationAlertDelivery | null {
  if (previous?.state === "delivered" || (previous?.state === "claimed" && (previous.lease_until_ms ?? 0) > nowMs)) return null;
  const delivery = previous ?? pendingDelivery();
  return { ...delivery, state: "claimed", attempts: Math.min(delivery.attempts + 1, 1_000_000),
    lease_id: leaseId, lease_until_ms: nowMs + LEASE_MS,
    // The process may have died after the provider accepted the email. Never resend it blindly.
    email_state: delivery.email_state === "sending" ? "unknown" : delivery.email_state };
}

function advanceDelivery(delivery: WebsitePreparationAlertDelivery, action: Action, nowMs: number) {
  if (action === "email_started" && !["not_started", "not_sent"].includes(delivery.email_state)) return null;
  const acknowledged = action === "delivered_slack" || action === "delivered_email";
  const retry = action.startsWith("retry");
  const next: WebsitePreparationAlertDelivery = { ...delivery,
    state: acknowledged ? "delivered" : retry ? "pending" : "claimed",
    lease_id: acknowledged || retry ? null : delivery.lease_id,
    lease_until_ms: acknowledged || retry ? null : nowMs + LEASE_MS,
    email_state: action === "email_started" ? "sending" : action === "delivered_email" ? "sent"
      : action === "retry_email_not_sent" ? "not_sent" : action === "retry_email_unknown" ? "unknown" : delivery.email_state,
    acknowledged_at_iso: acknowledged ? new Date(nowMs).toISOString() : null,
    last_error: retry ? (action === "retry_email_unknown" || delivery.email_state === "unknown"
      ? "email_acknowledgement_unknown" : "ops_alert_unacknowledged") : null };
  const due = acknowledged ? null : retry ? nowMs + Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** Math.min(delivery.attempts - 1, 8))
    : next.lease_until_ms;
  return { delivery: next, due };
}

/** A hung provider cannot hold the whole monitor pass or overlap a five-minute claim. */
async function bounded<T>(send: () => Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve().then(send), new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), TRANSPORT_TIMEOUT_MS);
    })]);
  } catch { return undefined; }
  finally { if (timer) clearTimeout(timer); }
}

async function current(claims: ClaimedAlert[], action: Action): Promise<ClaimedAlert[]> {
  const valid: ClaimedAlert[] = [];
  for (const claim of claims) {
    try { if (await claim.update(action)) valid.push(claim); }
    catch (error) { logger.warn({ err: error, alertId: claim.id }, "Could not update a website preparation alert claim"); }
  }
  return valid;
}

/** Slack first, with ops email as fallback. Every record in a batch is named.
 * Retries stay durable at a capped cadence until one channel acknowledges.
 * Slack is at-least-once if the process dies between acceptance and recording;
 * an ambiguous email remains unknown and only Slack is retried thereafter.
 */
async function report(claims: ClaimedAlert[], deps: AlertDeps, key: string, title: string): Promise<number> {
  let alerted = 0;
  for (let offset = 0; offset < claims.length; offset += 10) {
    const batch = await current(claims.slice(offset, offset + 10), "check");
    if (!batch.length) continue;
    const message = (rows: ClaimedAlert[]) => [`:rotating_light: Fullshift: ${title}`, ...rows.map(row => row.line)].join("\n");
    logger.error({ event: key, count: batch.length }, title);
    const slack = await bounded(() => (deps.alert || sendRateLimitedOpsAlert)(`${key}:${batch[0].id}`, message(batch)));
    if (slack && typeof slack === "object" && "sent" in slack && slack.sent === true) {
      alerted += (await current(batch, "delivered_slack")).length;
      continue;
    }
    // Re-read status and consent immediately before the fallback. Persist email
    // intent first so a lost acknowledgement cannot cause duplicate emails.
    const emailBatch = await current(batch, "email_started");
    if (emailBatch.length) {
      const result = await bounded(() => (deps.email || sendEmail)({ to: opsNoticeRecipient(), subject: `[ALERT] ${title}`,
        text: message(emailBatch).replace(/^:rotating_light: /, "") }));
      if (result?.sent === true) alerted += (await current(emailBatch, "delivered_email")).length;
      else await current(emailBatch, result?.outcome === "not_sent" || result?.provider === null
        ? "retry_email_not_sent" : "retry_email_unknown");
    }
    const emailed = new Set(emailBatch.map(row => row.id));
    await current(batch.filter(row => !emailed.has(row.id)), "retry");
  }
  return alerted;
}

function writeWatch(tx: any, ref: any, watch: WebsitePreparationWatch) {
  tx.set(ref, { [WEBSITE_PREPARATION_WATCH_FIELD]: watch, [WEBSITE_PREPARATION_WATCH_DUE_FIELD]: watch.due_at_ms },
    { mergeFields: [WEBSITE_PREPARATION_WATCH_FIELD, WEBSITE_PREPARATION_WATCH_DUE_FIELD] });
}

/** Claim due work, then acknowledge only a confirmed send. A crash leaves the
 * due index at the lease expiry; a newer status replaces and fences the claim. */
export async function scanWebsitePreparationWatch(deps: AlertDeps = {}): Promise<{ due: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { due: 0, alerted: 0 };
  const now = deps.now || Date.now;
  const rows = await store.collection(SESSIONS).where(WEBSITE_PREPARATION_WATCH_DUE_FIELD, "<=", now())
    .limit(Math.max(1, Math.min(deps.limit ?? 50, 200))).get();
  const claims: ClaimedAlert[] = [];
  for (const row of rows.docs) {
    const ref = store.collection(SESSIONS).doc(row.id), leaseId = randomUUID();
    try {
      const claimed = await store.runTransaction(async tx => {
        const data = (await tx.get(ref)).data() ?? {}, nowMs = now();
        const due = data[WEBSITE_PREPARATION_WATCH_DUE_FIELD];
        if (typeof due !== "number" || due > nowMs) return null;
        const watch = parseWebsitePreparationWatch(data[WEBSITE_PREPARATION_WATCH_FIELD]);
        const request = watch ? (await tx.get(store.collection("inboundRequests").doc(watch.request_id))).data() : undefined;
        if (!watch || watch.capture_id !== row.id) {
          tx.set(ref, { [WEBSITE_PREPARATION_WATCH_DUE_FIELD]: null }, { mergeFields: [WEBSITE_PREPARATION_WATCH_DUE_FIELD] });
          return null;
        }
        if (projectWebsiteCaptureRights(request).consent_revoked) {
          writeWatch(tx, ref, { ...watch, due_at_ms: null, delivery: { ...(watch.delivery ?? pendingDelivery()),
            state: "cancelled", lease_id: null, lease_until_ms: null } });
          return null;
        }
        if (watch.due_at_ms !== due) return null;
        const delivery = claimDelivery(watch.delivery, nowMs, leaseId);
        if (!delivery) return null;
        const next = { ...watch, due_at_ms: delivery.lease_until_ms, delivery };
        writeWatch(tx, ref, next);
        return next;
      });
      if (!claimed) continue;
      claims.push({ id: row.id, line: `- ${claimed.capture_id} (request ${claimed.request_id}): ${describe(claimed)}. `
        + `${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(claimed.request_id)}`,
      update: action => store.runTransaction(async tx => {
        const data = (await tx.get(ref)).data() ?? {}, nowMs = now();
        const watch = parseWebsitePreparationWatch(data[WEBSITE_PREPARATION_WATCH_FIELD]);
        if (!watch || watch.delivery?.lease_id !== leaseId || watch.delivery.state !== "claimed"
          || (watch.delivery.lease_until_ms ?? 0) <= nowMs) return false;
        const request = (await tx.get(store.collection("inboundRequests").doc(watch.request_id))).data();
        if (projectWebsiteCaptureRights(request).consent_revoked) {
          writeWatch(tx, ref, { ...watch, due_at_ms: null, delivery: { ...watch.delivery,
            state: "cancelled", lease_id: null, lease_until_ms: null } });
          return false;
        }
        const next = advanceDelivery(watch.delivery, action, nowMs);
        if (!next) return false;
        writeWatch(tx, ref, { ...watch, due_at_ms: next.due, delivery: next.delivery,
          alerted_at_iso: next.delivery.acknowledged_at_iso });
        return true;
      }) });
    } catch (error) {
      logger.warn({ err: error, captureId: row.id }, "Could not claim a website preparation watch");
    }
  }
  const alerted = await report(claims, deps, "website_preparation_watch", "Website captures need a look: preparation stuck, never reported, or ended");
  return { due: rows.docs.length, alerted };
}

const FINAL_STATES = new Set(["handed_off", "authority_ended"]);

/**
 * A capture uploaded before the watch shipped has none, so a capture that is
 * already stuck would never alert. Give each one a watch dated from its own
 * recorded upload; the due scan then reports it like any other. A field that is
 * present is preserved, except legacy pre-send alert marks whose delivery was
 * never confirmed. Those are recovered at the same bounded scan cadence.
 */
export async function backfillWebsitePreparationWatches(deps: AlertDeps = {}): Promise<{ scanned: number; started: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { scanned: 0, started: 0 };
  const nowMs = (deps.now || Date.now)();
  const limit = Math.max(1, Math.min(deps.limit ?? 50, 100));
  let scanned = 0, started = 0;
  for (const [field, value, cursor] of [
    ["browser_pending_delivery.state", "published", "website_preparation_watch_backfill_browser"],
    ["site_capture_bundle.schema_version", "site_capture_bundle_session.v1", "website_preparation_watch_backfill_bundle"],
  ] as const) {
    const rows = await automationBatch(store as unknown as FirebaseFirestore.Firestore,
      store.collection(SESSIONS).where(field, "==", value) as unknown as FirebaseFirestore.Query, cursor, limit) as unknown as { docs: Doc[] };
    for (const row of rows.docs) {
      scanned++;
      const previous = parseWebsitePreparationWatch(row.data()?.[WEBSITE_PREPARATION_WATCH_FIELD]);
      const legacy = previous?.alerted_at_iso && !previous.delivery;
      if (row.data()?.[WEBSITE_PREPARATION_WATCH_FIELD] !== undefined && !legacy) continue;
      try {
        const began = await store.runTransaction(async tx => {
          const ref = store.collection(SESSIONS).doc(row.id);
          const data = (await tx.get(ref)).data();
          if (!data) return false;
          const previous = parseWebsitePreparationWatch(data[WEBSITE_PREPARATION_WATCH_FIELD]);
          if (previous?.alerted_at_iso && !previous.delivery) {
            // A legacy timestamp was recorded before transport, so delivery is
            // unknown. Preserve it and retry Slack without duplicating email.
            const status = data.website_preparation?.status;
            if (status?.state && FINAL_STATES.has(status.state)) return false;
            writeWatch(tx, ref, { ...previous, due_at_ms: nowMs, alerted_at_iso: null,
              delivery: pendingDelivery(previous.alerted_at_iso) });
            return true;
          }
          if (data[WEBSITE_PREPARATION_WATCH_FIELD] !== undefined) return false;
          const source = data.browser_pending_delivery?.state === "published" ? data.browser_pending_delivery : data.site_capture_bundle;
          const { request_id: requestId, scene_id: sceneId, capture_id: captureId } = source ?? {};
          if (typeof requestId !== "string" || typeof sceneId !== "string" || captureId !== row.id
            || !isWebsitePreparationCapture(requestId, sceneId, captureId)) return false;
          const uploaded = Date.parse(String(source.completed_at_iso ?? source.recorded_at_iso ?? ""));
          const since = Number.isFinite(uploaded) ? Math.min(uploaded, nowMs) : nowMs;
          const status = data.website_preparation?.status;
          const state = typeof status?.state === "string" ? status.state : null;
          const attempt = Number.isSafeInteger(status?.attempt_count) && status.attempt_count > 0 ? status.attempt_count : null;
          const watch: WebsitePreparationWatch | null = state && FINAL_STATES.has(state) ? null : {
            schema_version: "website_preparation_watch.v1", request_id: requestId, capture_id: captureId,
            kind: state === "failed_terminal" ? "ended" : state ? "unchanged_state" : "awaiting_first_status",
            state, terminal_reason: state === "failed_terminal" && typeof status?.terminal_reason === "string" ? status.terminal_reason : null,
            attempt_count: attempt, since_iso: new Date(since).toISOString(), alerted_at_iso: null, delivery: null,
            due_at_ms: state === "failed_terminal" ? nowMs : since + (state ? stuckAlertMs() : firstStatusAlertMs()) };
          tx.set(ref, { [WEBSITE_PREPARATION_WATCH_FIELD]: watch, [WEBSITE_PREPARATION_WATCH_DUE_FIELD]: watch?.due_at_ms ?? null },
            { mergeFields: [WEBSITE_PREPARATION_WATCH_FIELD, WEBSITE_PREPARATION_WATCH_DUE_FIELD] });
          return watch !== null;
        });
        if (began) started++;
      } catch (error) {
        logger.warn({ err: error, captureId: row.id }, "Could not start a website preparation watch");
      }
    }
  }
  return { scanned, started };
}

/** The same recoverable delivery contract covers scenes that ended after hand-off. */
export async function scanEndedWebsiteSceneIntakes(deps: AlertDeps = {}): Promise<{ ended: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { ended: 0, alerted: 0 };
  const now = deps.now || Date.now, limit = Math.max(1, Math.min(deps.limit ?? 50, 100));
  const ended: { id: string; requestId: string }[] = [];
  for (const state of ["blocked", "expired", "accepted"]) {
    const rows = await automationBatch(store as unknown as FirebaseFirestore.Firestore,
      store.collection(SCENE_INTAKE_COLLECTION).where("state", "==", state) as unknown as FirebaseFirestore.Query,
      `website_scene_intake_alerts_${state}`, limit) as unknown as { docs: Doc[] };
    for (const row of rows.docs) {
      const data = row.data();
      // One ended by the simulation switch (owner, 2026-12-24) ended as decided: it is no fault.
      if (typeof data?.website_request_id === "string" && data.blocker !== "simulation_switched_off"
        && projectWebsiteSceneProgression(data)?.state === "ended")
        ended.push({ id: row.id, requestId: data.website_request_id });
    }
  }
  const claims: ClaimedAlert[] = [];
  for (const intake of ended) {
    const ref = store.collection(INTAKE_ALERT_COLLECTION).doc(intake.id);
    const sourceRef = store.collection(SCENE_INTAKE_COLLECTION).doc(intake.id), leaseId = randomUUID();
    const stillEnded = (data: any) => data?.website_request_id === intake.requestId && data.state !== "revoked"
      && projectWebsiteSceneProgression(data)?.state === "ended";
    try {
      const claimed = await store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(intake.requestId))).data(), nowMs = now();
        if (!stillEnded(source) || projectWebsiteCaptureRights(request).consent_revoked
          || (typeof marker.next_attempt_at_ms === "number" && marker.next_attempt_at_ms > nowMs)) return false;
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        // A newer or malformed delivery record is unknown, not permission to
        // send again. Preserve it for inspection instead of resetting it.
        if (marker.delivery !== undefined && marker.delivery !== null && !parsed.success) return false;
        const delivery = claimDelivery(parsed.success ? parsed.data : pendingDelivery(marker.alerted_at_iso), nowMs, leaseId);
        if (!delivery) return false;
        tx.set(ref, { intake_id: intake.id, request_id: intake.requestId, delivery,
          next_attempt_at_ms: delivery.lease_until_ms, alerted_at_iso: null }, { merge: true });
        return true;
      });
      if (!claimed) continue;
      claims.push({ id: intake.id, line: `- scene intake ${intake.id} (request ${intake.requestId}) cannot become runnable. `
        + `${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(intake.requestId)}`,
      update: action => store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(intake.requestId))).data(), nowMs = now();
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (!parsed.success || parsed.data.lease_id !== leaseId || parsed.data.state !== "claimed"
          || (parsed.data.lease_until_ms ?? 0) <= nowMs) return false;
        if (!stillEnded(source) || projectWebsiteCaptureRights(request).consent_revoked) {
          tx.set(ref, { delivery: { ...parsed.data, state: "cancelled", lease_id: null, lease_until_ms: null },
            next_attempt_at_ms: null }, { merge: true });
          return false;
        }
        const next = advanceDelivery(parsed.data, action, nowMs);
        if (!next) return false;
        tx.set(ref, { delivery: next.delivery, next_attempt_at_ms: next.due,
          alerted_at_iso: next.delivery.acknowledged_at_iso }, { merge: true });
        return true;
      }) });
    } catch (error) {
      logger.warn({ err: error, intakeId: intake.id }, "Could not claim a website scene intake alert");
    }
  }
  return { ended: ended.length, alerted: await report(claims, deps, "website_scene_intake_ended", "Website scenes stopped after hand-off") };
}

/**
 * A site owner said their job's success thresholds are wrong: the job holds,
 * and Fullshift's team is told once per hold, with its reason, through the same
 * recoverable delivery (Slack first, ops email as fallback). A hold the owner
 * has since replaced with a confirmation, a new proposal, or withdrawn consent
 * is never sent.
 */
export async function scanHeldOwnerSuccessThresholds(deps: AlertDeps = {}): Promise<{ held: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { held: 0, alerted: 0 };
  const now = deps.now || Date.now, limit = Math.max(1, Math.min(deps.limit ?? 50, 100));
  const rows = await automationBatch(store as unknown as FirebaseFirestore.Firestore,
    store.collection(SCENE_INTAKE_COLLECTION).where(OWNER_SUCCESS_HOLD_FIELD, "==", true) as unknown as FirebaseFirestore.Query,
    "website_owner_success_holds", limit) as unknown as { docs: Doc[] };
  const held = rows.docs.flatMap(row => {
    const data = row.data(), hold = currentOwnerSuccessHold(data);
    return hold && typeof data?.website_request_id === "string"
      ? [{ id: row.id, requestId: data.website_request_id as string, hold }] : [];
  });
  const claims: ClaimedAlert[] = [];
  for (const intake of held) {
    const alertId = `${intake.id}-${intake.hold.decision_digest.slice(7, 23)}`;
    const ref = store.collection(OWNER_HOLD_ALERT_COLLECTION).doc(alertId);
    const sourceRef = store.collection(SCENE_INTAKE_COLLECTION).doc(intake.id), leaseId = randomUUID();
    const stillHeld = (data: any) => data?.website_request_id === intake.requestId
      && currentOwnerSuccessHold(data)?.decision_digest === intake.hold.decision_digest;
    try {
      const claimed = await store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(intake.requestId))).data(), nowMs = now();
        if (!stillHeld(source) || projectWebsiteCaptureRights(request).consent_revoked
          || (typeof marker.next_attempt_at_ms === "number" && marker.next_attempt_at_ms > nowMs)) return false;
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (marker.delivery !== undefined && marker.delivery !== null && !parsed.success) return false;
        const delivery = claimDelivery(parsed.success ? parsed.data : pendingDelivery(), nowMs, leaseId);
        if (!delivery) return false;
        tx.set(ref, { intake_id: intake.id, request_id: intake.requestId, decision_digest: intake.hold.decision_digest,
          reason: intake.hold.reason, delivery, next_attempt_at_ms: delivery.lease_until_ms, alerted_at_iso: null }, { merge: true });
        return true;
      });
      if (!claimed) continue;
      const reason = intake.hold.reason ? OWNER_SUCCESS_HOLD_REASON_TEXT[intake.hold.reason] : "no reason given";
      claims.push({ id: alertId, line: `- request ${intake.requestId} (scene intake ${intake.id}): the site owner says the job's `
        + `success thresholds are wrong ("${reason}"). Review the thresholds and contact the site. `
        + `${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(intake.requestId)}`,
      update: action => store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(intake.requestId))).data(), nowMs = now();
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (!parsed.success || parsed.data.lease_id !== leaseId || parsed.data.state !== "claimed"
          || (parsed.data.lease_until_ms ?? 0) <= nowMs) return false;
        if (!stillHeld(source) || projectWebsiteCaptureRights(request).consent_revoked) {
          tx.set(ref, { delivery: { ...parsed.data, state: "cancelled", lease_id: null, lease_until_ms: null },
            next_attempt_at_ms: null }, { merge: true });
          return false;
        }
        const next = advanceDelivery(parsed.data, action, nowMs);
        if (!next) return false;
        tx.set(ref, { delivery: next.delivery, next_attempt_at_ms: next.due,
          alerted_at_iso: next.delivery.acknowledged_at_iso }, { merge: true });
        return true;
      }) });
    } catch (error) {
      logger.warn({ err: error, intakeId: intake.id }, "Could not claim an owner success-threshold hold alert");
    }
  }
  return { held: held.length, alerted: await report(claims, deps, "website_owner_success_held",
    "Site owners held their job's success thresholds") };
}

/**
 * The same recoverable delivery for a website job held at the scene stage: every
 * stored hold record that is blocked is reported once per outcome, until the
 * hold's outcome changes, it is released or closed, or the site's consent is
 * withdrawn.
 */
export async function scanHeldWebsiteEvaluations(deps: AlertDeps = {}): Promise<{ held: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { held: 0, alerted: 0 };
  const now = deps.now || Date.now, limit = Math.max(1, Math.min(deps.limit ?? 50, 100));
  const held: { id: string; key: string; requestId: string; outcome: string; reason: string | null }[] = [];
  const scenes = new Set<string>();
  for (const stored of ALERT_HOLD_OUTCOMES) {
    const rows = await automationBatch(store as unknown as FirebaseFirestore.Firestore,
      store.collection(POLICY_RUNS).where("screening_outcome", "==", stored) as unknown as FirebaseFirestore.Query,
      `website_evaluation_hold_alerts_${stored}`, limit) as unknown as { docs: Doc[] };
    for (const row of rows.docs) {
      const data = row.data();
      const requestId = data?.website_request_id, intent = data?.source_scene_intent_id, team = data?.team_namespace;
      if (!HELD_RECORD(data) || typeof requestId !== "string" || typeof intent !== "string" || typeof team !== "string"
        || scenes.has(`${intent}\u0000${team}`)) continue;
      scenes.add(`${intent}\u0000${team}`);
      held.push({ id: row.id, key: `${intent}:${stored}`, requestId, outcome: stored,
        reason: typeof data?.hold_reason_code === "string" ? data.hold_reason_code : null });
    }
  }
  const claims: ClaimedAlert[] = [];
  for (const run of held) {
    const ref = store.collection(EVALUATION_ALERT_COLLECTION).doc(run.key);
    const sourceRef = store.collection(POLICY_RUNS).doc(run.id), leaseId = randomUUID();
    // The hold is still blocked with the same outcome.
    const stillHeld = (data: any) => HELD_RECORD(data) && data?.screening_outcome === run.outcome;
    try {
      const claimed = await store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(run.requestId))).data(), nowMs = now();
        if (!stillHeld(source) || projectWebsiteCaptureRights(request).consent_revoked
          || (typeof marker.next_attempt_at_ms === "number" && marker.next_attempt_at_ms > nowMs)) return false;
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (marker.delivery !== undefined && marker.delivery !== null && !parsed.success) return false;
        const delivery = claimDelivery(parsed.success ? parsed.data : pendingDelivery(), nowMs, leaseId);
        if (!delivery) return false;
        tx.set(ref, { run_id: run.id, request_id: run.requestId, outcome: run.outcome, delivery,
          next_attempt_at_ms: delivery.lease_until_ms, alerted_at_iso: null }, { merge: true });
        return true;
      });
      if (!claimed) continue;
      claims.push({ id: run.id, line: `- hold ${run.id} (request ${run.requestId}) holds the scene stage: `
        + `${run.outcome}${run.reason ? ` (${run.reason})` : ""}. ${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(run.requestId)}`,
      update: action => store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(run.requestId))).data(), nowMs = now();
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (!parsed.success || parsed.data.lease_id !== leaseId || parsed.data.state !== "claimed"
          || (parsed.data.lease_until_ms ?? 0) <= nowMs) return false;
        if (!stillHeld(source) || projectWebsiteCaptureRights(request).consent_revoked) {
          tx.set(ref, { delivery: { ...parsed.data, state: "cancelled", lease_id: null, lease_until_ms: null },
            next_attempt_at_ms: null }, { merge: true });
          return false;
        }
        const next = advanceDelivery(parsed.data, action, nowMs);
        if (!next) return false;
        tx.set(ref, { delivery: next.delivery, next_attempt_at_ms: next.due,
          alerted_at_iso: next.delivery.acknowledged_at_iso }, { merge: true });
        return true;
      }) });
    } catch (error) {
      logger.warn({ err: error, runId: run.id }, "Could not claim a held website evaluation alert");
    }
  }
  return { held: held.length, alerted: await report(claims, deps, "website_evaluation_held", "Website jobs held at the scene stage") };
}

const OVER_BUDGET_ALERT_COLLECTION = "opsWebsiteJobOverBudgetAlerts";
/** The per-job markers beside the over-budget ones (`websiteJobAlert` in websiteSceneSponsorship). */
const JOB_ALERT_KINDS = ["safety_limit", "screening_over_safety_limit", "screening_job_ceiling", "spend_unreadable"] as const;
type JobAlertKind = typeof JOB_ALERT_KINDS[number];
const usd = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(2)}` : "unknown";

const JOB_ALERT_LINE: Record<JobAlertKind, (value: Record<string, any>) => string> = {
  safety_limit: value => `reached its safety limit of ${usd(value.safety_limit_usd ?? value.job_ceiling_usd)} `
    + `(${usd(value.job_reserved_or_settled_before_usd)} already held or spent; ${usd(value.additional_cost_usd)} more was asked for). `
    + "It was refused. Something may be broken: a person needs to look before this job spends more.",
  screening_over_safety_limit: value => `: the Pipeline reported testing above this job's safety limit of ${usd(value.safety_limit_usd)} `
    + `(limit $${value.limit_usd}, committed $${value.committed_upper_bound_usd}, campaign ${value.campaign_id}). `
    + "The result was kept and counted in full, so the job admits no more spend. A person needs to look.",
  screening_job_ceiling: value => `: testing held ${value.candidate_count ?? "some"} AI robot(s) back at this job's limit of `
    + `${usd(value.job_ceiling_usd)} (campaign ${value.campaign_id}). Nothing raises a job's cap (owner, 2026-11-19); `
    + "the job ships what it has.",
  spend_unreadable: value => `: this job's spend cannot be read: ${(Array.isArray(value.records) ? value.records : []).join(", ")
    || "a record"}${value.record_count > 20 ? ` and ${value.record_count - 20} more` : ""}. It is counted as before; a person needs to look.`,
};

/**
 * Owner decision 2026-11-10 (ended 2026-11-19: one cap at $40 per job, nothing passes it, so no new
 * over-budget or safety-limit marker is written; markers already stored are still reported once): a job
 * whose grant names the automatic budget extension is not stopped by its own dollar figures; the owner is
 * told early instead. The reservation
 * that first takes a job past its original budget records one marker per job and grant
 * (reserveWebsitePreparationSpend); this pass reports it once, through the same
 * recoverable delivery (Slack first, ops email as fallback). Internal only: nothing is
 * sent to the site. A site that withdrew consent is not reported. The account's monthly
 * limit is the host's; its 50/80/100% alerts are the host's own and are not repeated here.
 *
 * Owner decision 2026-11-11: the same collection carries one marker per job that reached its
 * safety limit (the job ceiling, refused on every grant), reported here under its own title.
 */
export async function scanOverBudgetWebsiteJobs(deps: AlertDeps = {}): Promise<{ due: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { due: 0, alerted: 0 };
  const now = deps.now || Date.now;
  const rows = await store.collection(OVER_BUDGET_ALERT_COLLECTION).where("next_attempt_at_ms", "<=", now())
    .limit(Math.max(1, Math.min(deps.limit ?? 50, 200))).get();
  const jobClaims: Record<JobAlertKind, ClaimedAlert[]> = { safety_limit: [], screening_over_safety_limit: [], screening_job_ceiling: [],
    spend_unreadable: [] };
  for (const row of rows.docs) {
    const ref = store.collection(OVER_BUDGET_ALERT_COLLECTION).doc(row.id), leaseId = randomUUID();
    const requestId = row.data()?.request_id;
    if (typeof requestId !== "string") continue;
    const cancel = (tx: any, delivery: WebsitePreparationAlertDelivery) => tx.set(ref, { delivery: { ...delivery,
      state: "cancelled", lease_id: null, lease_until_ms: null }, next_attempt_at_ms: null }, { merge: true });
    try {
      const claimed = await store.runTransaction(async tx => {
        const marker = (await tx.get(ref)).data() ?? {}, nowMs = now();
        const request = (await tx.get(store.collection("inboundRequests").doc(requestId))).data();
        if (marker.request_id !== requestId || typeof marker.next_attempt_at_ms !== "number"
          || marker.next_attempt_at_ms > nowMs) return null;
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        // A newer or malformed delivery record is unknown, not permission to send again.
        if (marker.delivery !== undefined && marker.delivery !== null && !parsed.success) return null;
        if (projectWebsiteCaptureRights(request).consent_revoked) {
          cancel(tx, parsed.success ? parsed.data : pendingDelivery());
          return null;
        }
        const kind = JOB_ALERT_KINDS.find(name => marker[name] && typeof marker[name] === "object");
        // An over-budget marker from the retired budget extension is not reported (2026-11-22): cleared, no alert.
        if (!kind) {
          cancel(tx, parsed.success ? parsed.data : pendingDelivery());
          return null;
        }
        const delivery = claimDelivery(parsed.success ? parsed.data : pendingDelivery(), nowMs, leaseId);
        if (!delivery) return null;
        tx.set(ref, { delivery, next_attempt_at_ms: delivery.lease_until_ms, alerted_at_iso: null }, { merge: true });
        return { kind, value: marker[kind] as Record<string, any> };
      });
      if (!claimed) continue;
      const update: ClaimedAlert["update"] = action => store.runTransaction(async tx => {
        const marker = (await tx.get(ref)).data() ?? {}, nowMs = now();
        const request = (await tx.get(store.collection("inboundRequests").doc(requestId))).data();
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (!parsed.success || parsed.data.lease_id !== leaseId || parsed.data.state !== "claimed"
          || (parsed.data.lease_until_ms ?? 0) <= nowMs) return false;
        if (projectWebsiteCaptureRights(request).consent_revoked) { cancel(tx, parsed.data); return false; }
        const next = advanceDelivery(parsed.data, action, nowMs);
        if (!next) return false;
        tx.set(ref, { delivery: next.delivery, next_attempt_at_ms: next.due,
          alerted_at_iso: next.delivery.acknowledged_at_iso }, { merge: true });
        return true;
      });
      // Owner decision 2026-11-11: one alert per job for each thing about its safety limit a person needs to see.
      const line = JOB_ALERT_LINE[claimed.kind](claimed.value);
      jobClaims[claimed.kind].push({ id: row.id, line: `- request ${requestId}${line.startsWith(":") ? "" : " "}${line} `
        + `${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(requestId)}`, update });
    } catch (error) {
      logger.warn({ err: error, alertId: row.id }, "Could not claim a website job over-budget alert");
    }
  }
  const alerted = await report(jobClaims.safety_limit, deps, "website_job_safety_limit",
      "Website jobs reached their safety limit and need a person to look")
    + await report(jobClaims.screening_over_safety_limit, deps, "website_job_screening_over_safety_limit",
      "The Pipeline reported testing above a website job's safety limit")
    + await report(jobClaims.screening_job_ceiling, deps, "website_job_screening_job_ceiling",
      "Website job testing held robots back at the job's limit")
    + await report(jobClaims.spend_unreadable, deps, "website_job_spend_unreadable",
      "A website job's spend cannot be read");
  return { due: rows.docs.length, alerted };
}

async function storedVideoTimeMs(objectName: string): Promise<number | null> {
  if (!storageAdmin) return null;
  try {
    const [metadata] = await storageAdmin.bucket(process.env.FIREBASE_STORAGE_BUCKET || "blueprint-8c1ca.appspot.com")
      .file(objectName).getMetadata();
    const created = Date.parse(String(metadata.timeCreated ?? ""));
    return Number.isFinite(created) ? created : 0;
  } catch (error) {
    if ((error as { code?: unknown })?.code === 404) return null;
    throw error;
  }
}

/**
 * A website video we hold that was never sent to processing: its journal write failed, its delivery is held, or it was
 * stored with no record at all. The preparation watch starts at publication, so none of these would reach anyone.
 */
export async function scanUnpublishedWebsiteVideos(deps: AlertDeps & {
  videoStoredAtMs?: (objectName: string) => Promise<number | null>;
} = {}): Promise<{ stuck: number; alerted: number }> {
  const store = deps.store === undefined ? (dbAdmin as unknown as Store | null) : deps.store;
  if (!store) return { stuck: 0, alerted: 0 };
  const now = deps.now || Date.now, limit = Math.max(1, Math.min(deps.limit ?? 100, 100));
  const sessions = store.collection(SESSIONS);
  // Sessions from before the due time was written are given one, a page a pass; one already sent is owed nothing.
  await backfillDuePage({ name: "unpublished_video_due_backfill", field: UNPUBLISHED_VIDEO_DUE_FIELD, pageSize: 200, nowMs: now(),
    query: sessions.where("browser_modern_attempt", "==", true) as unknown as FirebaseFirestore.Query,
    visit: async doc => {
      const data = doc.data() ?? {};
      if (data.site_capture_bundle_claim || data.browser_pending_delivery?.state === "published") return;
      await stampDueIfMissing(doc.ref, UNPUBLISHED_VIDEO_DUE_FIELD, now());
    } });
  // Only the sessions due a look, the earliest first: a sent video is never read again.
  const rows = await (sessions.where(UNPUBLISHED_VIDEO_DUE_FIELD, "<=", now()) as unknown as FirebaseFirestore.Query)
    .orderBy(UNPUBLISHED_VIDEO_DUE_FIELD).limit(limit).get() as unknown as { docs: Doc[] };
  /** The next look, unless a new upload attempt stamped the session since this pass read it. */
  const lookAgain = (id: string, observed: unknown, at: number | null) => store.runTransaction(async tx => {
    const ref = sessions.doc(id);
    if ((await tx.get(ref)).data()?.[UNPUBLISHED_VIDEO_DUE_FIELD] === observed) tx.set(ref, { [UNPUBLISHED_VIDEO_DUE_FIELD]: at }, { merge: true });
  });
  let stuck = 0;
  const claims: ClaimedAlert[] = [];
  for (const row of rows.docs) {
    const observed = row.data()?.[UNPUBLISHED_VIDEO_DUE_FIELD];
    let next: number | null = now() + DAY_MS;
    try {
      const data = row.data() ?? {};
      const pending = data.browser_pending_delivery;
      if (data.site_capture_bundle_claim || pending?.state === "published") { next = null; continue; }
      const journal = data.browser_stored_upload ?? pending;
      const name = String(data.browser_canonical_video_name ?? data.browser_upload_intent?.object_name ?? "");
      const requestId = journal?.request_id ?? /^scenes\/site-([^/]+)\//.exec(name)?.[1];
      if (typeof requestId !== "string") continue;
      let since = Date.parse(String((journal ?? data.browser_upload_intent)?.completed_at_iso ?? ""));
      if (!journal) {
        const created = await (deps.videoStoredAtMs ?? storedVideoTimeMs)(name);
        if (created === null) {
          // Nothing stored: a slow upload may still land, so hourly for a day, then daily.
          // An upload begun by the version before the start time was written has only its reservation to go by.
          const startedMs = Number(data[UNPUBLISHED_VIDEO_SINCE_FIELD] ?? data.browser_upload_reservation?.expires_at_ms ?? 0);
          if (now() - startedMs < DAY_MS) next = now() + HOUR_MS;
          continue;
        }
        since = created || since || 0;
      }
      if (!Number.isFinite(since)) continue;
      if (now() - since < UNPUBLISHED_ALERT_MS) { next = since + UNPUBLISHED_ALERT_MS; continue; }
      stuck++;
      const ref = store.collection(UNPUBLISHED_ALERT_COLLECTION).doc(row.id), leaseId = randomUUID();
      const sourceRef = store.collection(SESSIONS).doc(row.id);
      const stillStuck = (source: any, request: any) => source?.browser_pending_delivery?.state !== "published"
        && !projectWebsiteCaptureRights(request).consent_revoked;
      const claimed = await store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(requestId))).data(), nowMs = now();
        // Sent or withdrawn: nothing more is owed.
        if (!stillStuck(source, request)) { next = null; return false; }
        if (typeof marker.next_attempt_at_ms === "number" && marker.next_attempt_at_ms > nowMs) {
          next = marker.next_attempt_at_ms; return false;
        }
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (marker.delivery !== undefined && marker.delivery !== null && !parsed.success) return false;
        const delivery = claimDelivery(parsed.success ? parsed.data : pendingDelivery(), nowMs, leaseId);
        // An alert that reached a person is not looked at again.
        if (!delivery) { if (marker.next_attempt_at_ms === null) next = null; return false; }
        tx.set(ref, { capture_id: row.id, request_id: requestId, delivery,
          next_attempt_at_ms: delivery.lease_until_ms, alerted_at_iso: null }, { merge: true });
        return true;
      });
      if (!claimed) continue;
      // The next pass reads what became of the alert, and tries again if it reached no one.
      next = now() + 5 * 60_000;
      claims.push({ id: row.id, line: `- ${row.id} (request ${requestId}): video stored`
        + `${since ? ` since ${new Date(since).toISOString()}` : ""}, not sent to processing. `
        + `${appBaseUrl()}/admin/jobs?job=${encodeURIComponent(requestId)}`,
      update: action => store.runTransaction(async tx => {
        const source = (await tx.get(sourceRef)).data(), marker = (await tx.get(ref)).data() ?? {};
        const request = (await tx.get(store.collection("inboundRequests").doc(requestId))).data(), nowMs = now();
        const parsed = websitePreparationAlertDeliverySchema.safeParse(marker.delivery);
        if (!parsed.success || parsed.data.lease_id !== leaseId || parsed.data.state !== "claimed"
          || (parsed.data.lease_until_ms ?? 0) <= nowMs) return false;
        if (!stillStuck(source, request)) {
          tx.set(ref, { delivery: { ...parsed.data, state: "cancelled", lease_id: null, lease_until_ms: null },
            next_attempt_at_ms: null }, { merge: true });
          return false;
        }
        const next = advanceDelivery(parsed.data, action, nowMs);
        if (!next) return false;
        tx.set(ref, { delivery: next.delivery, next_attempt_at_ms: next.due,
          alerted_at_iso: next.delivery.acknowledged_at_iso }, { merge: true });
        return true;
      }) });
    } catch (error) {
      logger.warn({ err: error, captureId: row.id }, "Could not check a stored website video");
      next = now() + 5 * 60_000;
    } finally {
      // A look whose own write fails leaves the session due, so the next pass reads it again.
      await lookAgain(row.id, observed, next)
        .catch(error => logger.warn({ err: error, captureId: row.id }, "Could not set a website video's next check"));
    }
  }
  return { stuck, alerted: await report(claims, deps, "website_video_unprocessed",
    "Website videos stored but not sent to processing") };
}
