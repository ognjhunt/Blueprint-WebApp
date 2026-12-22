import { CHECK_AD_NOTICE, testCampaign, paidSource, numericAd, eligibleReviewAd, REVIEW_PERMISSION } from "../../client/src/lib/paidSource";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { z } from "zod";
import { CLICK_TARGETS, CLIENT_EVENTS, DEVICES, MEASURE_PAGES, OUTCOMES,
  type MeasurementEvent, type OutcomeName, type VisitContext } from "../../client/src/lib/measurementContract";
import { dailyCapSubjectKey } from "./durableDailyCaps";
import { forwardMeasurement, forwardMeta } from "./measurementVendors";
import { logger } from "../logger";

const DAY_MS = 86_400_000;
const RETENTION_DAYS = 30;
const MAX_REPORT_ROWS = 10_000;
const COLLECTION = "websiteMeasurements";

export function measurementEnabled() {
  return process.env.FULLSHIFT_ANALYTICS === "on";
}

// All fields crossing the browser boundary use closed enums, bounded numbers or opaque identifiers.
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const tag = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const paidId = z.string().regex(numericAd);
const tags = z.strictObject({
  source: tag.optional(), medium: tag.optional(), campaign: tag.optional(), ref: tag.optional(),
  ad: paidId.optional(), adset: paidId.optional(),
}).refine(value => {
  if (!value.ad && !value.adset) return true;
  return paidSource(value.source, value.medium);
});
const visit = z.strictObject({
  analytics: z.boolean(), marketing: z.boolean(), replay: z.boolean(), page: z.enum(MEASURE_PAGES),
  visitor: uuid.optional(), session: uuid.optional(), returning: z.boolean().optional(), device: z.enum(DEVICES).optional(),
  tags: tags.optional(),
});

function validConsent(ctx: VisitContext) {
  if (!ctx.analytics) return !ctx.replay && [ctx.visitor, ctx.session, ctx.returning, ctx.device, ctx.tags].every(v => v === undefined);
  return Boolean(ctx.visitor && ctx.session && ctx.device && typeof ctx.returning === "boolean");
}
const visitHeader = visit.extend({ checkAdNotice: z.literal(CHECK_AD_NOTICE).optional() }).refine(validConsent);

function readVisit(req: Request) {
  if (!permitsMeasurement(req)) return;
  const raw = req.get("x-fullshift-visit");
  if (!raw || raw.length > 2048) return;
  try {
    const parsed = visitHeader.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* Ignore malformed optional metadata. */ }
}

// A consented session can identify the first paid link even without verification.
// Never pass visitor/session IDs, free text or advertising consent into the archive.
export function checkAttribution(req: Request) {
  const ctx = readVisit(req);
  if (!ctx?.analytics || ctx.checkAdNotice !== CHECK_AD_NOTICE) return;
  if (testCampaign(ctx.tags)) return { internalTest: true } as const;
  const ad = eligibleReviewAd(ctx.tags);
  if (ad) return { ad, notice: CHECK_AD_NOTICE } as const;
}

const metrics = {
  activeMs: z.number().int().min(1).max(60_000).optional(),
  depth: z.number().int().min(0).max(100).optional(),
  target: z.enum(CLICK_TARGETS).optional(),
  x: z.number().int().min(0).max(19).optional(), y: z.number().int().min(0).max(19).optional(),
};
export const publicMeasurement = visit.extend({ id: uuid, name: z.enum(CLIENT_EVENTS), ...metrics }).refine(e => {
  if (!e.analytics || !validConsent(e)) return false;
  if ((e.name === "active_time") !== (e.activeMs !== undefined)) return false;
  if ((e.name === "scroll") !== (e.depth !== undefined)) return false;
  if ((e.name === "click") !== (e.target !== undefined)) return false;
  if (e.x !== undefined || e.y !== undefined) return e.name === "click" && e.replay && e.x !== undefined && e.y !== undefined;
  return true;
});

export function permitsMeasurement(req: Request) {
  return measurementEnabled() && req.get("sec-gpc") !== "1" && req.get("dnt") !== "1";
}

function collection() {
  if (!dbAdmin) throw new Error("Measurement storage unavailable");
  return dbAdmin.collection(COLLECTION);
}

// A create precondition makes retries and concurrent successes share one stored event.
// The Firestore TTL policy on expiresAt also runs while the application is stopped.
async function createEvent(id: string, event: MeasurementEvent) {
  try {
    await collection().doc(id).create({ ...event, expiresAt: new Date(event.at + RETENTION_DAYS * DAY_MS) });
    scheduleCleanup(event.at);
    return true;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error &&
        (error.code === 6 || error.code === "already-exists")) return false;
    throw error;
  }
}

// Bound both the frequency and work per pass. TTL remains the primary policy during idle periods.
let nextCleanupAt = 0;
function scheduleCleanup(now: number) {
  if (now < nextCleanupAt) return;
  nextCleanupAt = now + 60_000;
  background(deleteExpiredMeasurements(now));
}

export async function deleteExpiredMeasurements(now: number) {
  if (!dbAdmin || !measurementEnabled()) return;
  const expired = await collection().where("at", "<=", now - RETENTION_DAYS * DAY_MS).limit(200).get();
  if (expired.empty) return;
  const batch = dbAdmin.batch();
  for (const doc of expired.docs) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
  await batch.commit();
}

function background(work: Promise<unknown>) {
  void work.catch(() => logger.warn("Could not deliver a website measurement"));
}

export async function ingestMeasurement(req: Request) {
  if (!permitsMeasurement(req)) return "ignored";
  const parsed = publicMeasurement.safeParse(req.body);
  if (!parsed.success) return "invalid";
  const event = { ...parsed.data, at: Date.now() };
  if (process.env.FULLSHIFT_REPLAY !== "on") {
    event.replay = false;
    delete event.x;
    delete event.y;
  }
  if (await createEvent("client_" + event.id, event) && event.name !== "verification_started")
    background(forwardMeasurement(event));
  return "accepted";
}

const META_OUTCOMES: ReadonlySet<OutcomeName> = new Set(["email_verified", "job_posted", "check_completed"]);

// Called on the server's successful business path. Measurement must never change its result.
export function recordOutcome(req: Request, res: Response, name: OutcomeName, stableKey?: string, signup?: { cityProvided: boolean; reviewPermission?: typeof REVIEW_PERMISSION; at?: number }): void {
  try {
    if (!OUTCOMES.includes(name)) return;
    const visit = readVisit(req);
    if (!visit) return;
    const { checkAdNotice: _privateNotice, ...ctx } = visit;
    if (process.env.FULLSHIFT_REPLAY !== "on") ctx.replay = false;
    const meta = ctx.marketing && META_OUTCOMES.has(name);
    if (!ctx.analytics && !meta) return;
    const id = stableKey ? dailyCapSubjectKey("measurement-" + name, stableKey) : randomUUID();
    if (meta && !res.headersSent) res.set("X-Fullshift-Conversion", JSON.stringify({ name, id }));
    // Marketing-only consent cannot create a first-party record. Meta deduplicates the stable ID.
    if (!ctx.analytics) {
      if (meta) background(forwardMeta(req, name, id, ctx.page));
      return;
    }
    const event = { ...ctx, id, name, at: name === "email_verified" && signup?.at ? signup.at : Date.now() };
    // Keep field completion on the first-party record only. Never forward it.
    const stored: MeasurementEvent = name === "email_verified" && typeof signup?.cityProvided === "boolean"
      ? { ...event, cityProvided: signup.cityProvided,
          ...(signup.reviewPermission === REVIEW_PERMISSION && stableKey && signup.at && eligibleReviewAd(ctx.tags)
            ? { reviewPermission: REVIEW_PERMISSION } : {}) } : event;
    background(createEvent("outcome_" + id, stored).then(created => {
      if (!created) return;
      background(forwardMeasurement(event));
      if (meta) background(forwardMeta(req, name, id, ctx.page));
    }));
  } catch {
    // Invalid request metadata or a missing measurement secret cannot affect the business response.
  }
}

export async function readMeasurementWindow(days: number, now = Date.now()) {
  if (!Number.isInteger(days) || days < 1 || days > RETENTION_DAYS) throw new Error("Invalid measurement window");
  const from = Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS;
  return readMeasurementRange(from, now + 1);
}

export async function readMeasurementRange(from: number, end: number) {
  const now = end - 1;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(end) || end <= from || end - from > RETENTION_DAYS * DAY_MS)
    throw new Error("Invalid measurement window");
  const result = await collection().where("at", ">=", from).where("at", "<=", now)
    .orderBy("at", "desc").limit(MAX_REPORT_ROWS + 1).get();
  const events = result.docs.slice(0, MAX_REPORT_ROWS).map(doc => {
    const { expiresAt: _expiry, ...event } = doc.data();
    return event as MeasurementEvent;
  });
  return { events, truncated: result.size > MAX_REPORT_ROWS };
}
