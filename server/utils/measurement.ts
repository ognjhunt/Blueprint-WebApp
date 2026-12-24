import { placements, assetTag, revisionTag, CHECK_AD_NOTICE, testCampaign, paidSource, numericAd, eligibleReviewAd, REVIEW_PERMISSION } from "../../client/src/lib/paidSource";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { z } from "zod";
import { BRAND } from "../../client/src/data/brand";
import { CLICK_TARGETS, CLIENT_EVENTS, DEVICES, MEASURE_PAGES, OUTCOMES,
  type InternalReason, type MeasurementEvent, type OutcomeName, type VisitContext, type VisitOrigin } from "../../client/src/lib/measurementContract";
import { dailyCapSubjectKey } from "./durableDailyCaps";
import { forwardMeasurement, forwardMeta } from "./measurementVendors";
import { logger } from "../logger";

import { applyStaffClassifications } from "./measurementQa";
import { isStaffQa } from "./staffQa";
import { isStaffBrowser, isStaffNetwork, isStaffNetworkNow } from "./staffBrowser";
import { originOf, placeOf, visitLocationOn } from "./visitOrigin";
import { clientIp } from "./clientIp";
import { MAX_EVENT_AGE, MAX_REPORT_EVENTS, MAX_REPORT_ROWS, REPORT_PAGE, storedEvents } from "./measurementRows";

const DAY_MS = 86_400_000;
const RETENTION_DAYS = 30;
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
  revision: z.string().regex(revisionTag).optional(),
  placement: z.enum(placements).optional(), asset: z.string().regex(assetTag).optional(),
}).refine(value => {
  if ((value.placement || value.asset || value.revision) && !value.ad) return false;
  if (!value.ad && !value.adset) return true;
  return paidSource(value.source, value.medium);
});
const visit = z.strictObject({
  analytics: z.boolean(), marketing: z.boolean(), replay: z.boolean(), page: z.enum(MEASURE_PAGES),
  visitor: uuid.optional(), session: uuid.optional(), returning: z.boolean().optional(), device: z.enum(DEVICES).optional(),
  tags: tags.optional(), automated: z.literal(true).optional(),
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
type CheckAttribution = { ad: string; notice: typeof CHECK_AD_NOTICE; internalTest?: true }
  | { internalTest: true; ad?: undefined; notice?: undefined };
export function checkAttribution(req: Request): CheckAttribution | undefined {
  const staff = isStaffQa(req) || isStaffBrowser(req);
  const ctx = readVisit(req);
  if (ctx?.analytics && testCampaign(ctx.tags)) return { internalTest: true };
  if (ctx?.analytics && ctx.checkAdNotice === CHECK_AD_NOTICE) {
    const ad = eligibleReviewAd(ctx.tags);
    if (ad) return { ad, notice: CHECK_AD_NOTICE, ...(staff ? { internalTest: true as const } : {}) } as const;
  }
  if (staff) return { internalTest: true } as const;
}

export function isQaRequest(req: Request) {
  return isStaffQa(req) || testCampaign(readVisit(req)?.tags);
}

const metrics = {
  activeMs: z.number().int().min(1).max(60_000).optional(),
  depth: z.number().int().min(0).max(100).optional(),
  target: z.enum(CLICK_TARGETS).optional(),
  x: z.number().int().min(0).max(19).optional(), y: z.number().int().min(0).max(19).optional(),
};
type Detail = { name: string; activeMs?: number; depth?: number; target?: string; x?: number; y?: number };
// Each event carries its own detail and no other.
function validDetail(e: Detail, replay: boolean) {
  if ((e.name === "active_time") !== (e.activeMs !== undefined)) return false;
  if ((e.name === "scroll") !== (e.depth !== undefined)) return false;
  if ((e.name === "click") !== (e.target !== undefined)) return false;
  if (e.x !== undefined || e.y !== undefined) return e.name === "click" && replay && e.x !== undefined && e.y !== undefined;
  return true;
}
/** One event a request: what tabs opened before this release still send. */
export const publicMeasurement = visit.extend({ id: uuid, name: z.enum(CLIENT_EVENTS), ...metrics })
  .refine(e => e.analytics && validConsent(e) && validDetail(e, e.replay));
/** One flush: the visit's fields once, under the flush's own id, and up to twenty events. */
const flushedEvent = z.strictObject({ id: uuid, name: z.enum(CLIENT_EVENTS), page: z.enum(MEASURE_PAGES).optional(),
  ageMs: z.number().int().min(0), ...metrics });
const publicFlush = visit.extend({ id: uuid, events: z.array(flushedEvent).min(1).max(20) })
  .refine(f => f.analytics && validConsent(f) && f.events.every(e => validDetail(e, f.replay)));

export function permitsMeasurement(req: Request) {
  return measurementEnabled() && req.get("sec-gpc") !== "1" && req.get("dnt") !== "1";
}

function collection() {
  if (!dbAdmin) throw new Error("Measurement storage unavailable");
  return dbAdmin.collection(COLLECTION);
}

// A create precondition makes retries and concurrent successes share one stored document.
// The Firestore TTL policy on expiresAt also runs while the application is stopped.
async function createRow(id: string, row: { at: number }) {
  try {
    await collection().doc(id).create({ ...row, expiresAt: new Date(row.at + RETENTION_DAYS * DAY_MS) });
    scheduleCleanup(row.at);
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

// A preview or another copy of the site is us, not a visitor.
function notLiveSite(req: Request) {
  if (process.env.NODE_ENV !== "production") return false;
  const host = req.get("host")?.toLowerCase().replace(/(:\d+)?$/, "");
  return !!host && !BRAND.hosts.some(live => live === host);
}

// Why a visit is ours, strongest first. A visit with no reason is a visitor's.
function internalReason(req: Request, staffTest: boolean, staffNetwork: boolean): InternalReason | undefined {
  if (staffTest) return "staff_test";
  if (isStaffBrowser(req)) return "staff_browser";
  if (staffNetwork) return "staff_network";
  if (notLiveSite(req)) return "not_live_site";
}

// Ours and machines' visits go to no vendor. A hosting network can carry a person, so those still do.
const forwardable = (internal?: InternalReason, origin?: VisitOrigin) => !internal && (!origin || origin === "cloud_network");

function labels(internal?: InternalReason, origin?: VisitOrigin) {
  return { ...(internal ? { internalTest: true as const, internalReason: internal } : {}), ...(origin ? { origin } : {}) };
}

// Looked up from the address for a visitor's page view or outcome. The address itself goes no further.
function placeFields(req: Request, internal?: InternalReason) {
  if (internal || !visitLocationOn()) return {};
  try {
    const place = placeOf(clientIp(req), req.get("cf-ipcountry"));
    return place ? { place } : {};
  } catch { return {}; }
}

function background(work: Promise<unknown>) {
  void work.catch(() => logger.warn("Could not deliver a website measurement"));
}

// The site's own report keeps active time and scroll. PostHog is billed by the event, so it gets neither.
const UNFORWARDED = new Set<MeasurementEvent["name"]>(["active_time", "scroll", "verification_started"]);

export async function ingestMeasurement(req: Request) {
  if (!permitsMeasurement(req)) return "ignored";
  const batched = Array.isArray(req.body?.events);
  const parsed = batched ? publicFlush.safeParse(req.body) : publicMeasurement.safeParse(req.body);
  if (!parsed.success) return "invalid";
  const { automated, ...data } = parsed.data;
  const staffTest = isStaffQa(req) || testCampaign(data.tags);
  const internal = internalReason(req, staffTest, await isStaffNetwork(req));
  const origin = originOf(req, automated);
  const now = Date.now();
  const replay = process.env.FULLSHIFT_REPLAY === "on" && data.replay;
  // Both shapes become one list of events, each at the server's time less a bounded wait in the browser.
  const sent = "events" in data ? data.events : [{ ...data, ageMs: 0 }];
  let placed: ReturnType<typeof placeFields> | undefined;
  const events = sent.map(item => {
    const { ageMs, ...event } = item;
    const at = now - Math.min(ageMs, MAX_EVENT_AGE);
    if (process.env.FULLSHIFT_REPLAY !== "on") { delete event.x; delete event.y; }
    return { ...event, at, ...(event.name === "page_view" ? placed ??= placeFields(req, internal) : {}) };
  });
  let id: string, row: { at: number; [field: string]: unknown };
  if ("events" in data) {
    const { id: flush, events: _sent, ...fields } = data;
    id = flush;
    row = { ...fields, replay, ...labels(internal, origin), at: Math.max(...events.map(e => e.at)), events };
  } else {
    id = data.id;
    row = { ...events[0], replay, ...labels(internal, origin) };
  }
  if (await createRow("client_" + id, row) && forwardable(internal, origin)) {
    // The visit fields, without the labels and the place: those stay first-party.
    const { id: _id, events: _events, ...fields } = data as typeof data & { events?: unknown };
    for (const { place: _place, ...event } of events as (typeof events[number] & { place?: unknown })[]) {
      if (!UNFORWARDED.has(event.name)) background(forwardMeasurement({ ...fields, ...event, replay } as MeasurementEvent));
    }
  }
  return "accepted";
}

const META_OUTCOMES: ReadonlySet<OutcomeName> = new Set(["email_verified", "waitlist_joined", "job_posted", "check_completed"]);

// Called on the server's successful business path. Measurement must never change its result.
export function recordOutcome(req: Request, res: Response, name: OutcomeName, stableKey?: string, signup?: { cityProvided: boolean; reviewPermission?: typeof REVIEW_PERMISSION; at?: number; internalTest?: boolean }): void {
  try {
    if (!OUTCOMES.includes(name)) return;
    const visit = readVisit(req);
    if (!visit) return;
    const { checkAdNotice: _privateNotice, automated, ...ctx } = visit;
    if (process.env.FULLSHIFT_REPLAY !== "on") ctx.replay = false;
    const internal = internalReason(req, signup?.internalTest === true || isStaffQa(req) || testCampaign(ctx.tags),
      isStaffNetworkNow(req));
    const origin = originOf(req, automated);
    const vendors = forwardable(internal, origin);
    const meta = vendors && ctx.marketing && META_OUTCOMES.has(name);
    if (!ctx.analytics && !meta) return;
    const id = stableKey ? dailyCapSubjectKey("measurement-" + name, stableKey) : randomUUID();
    // The new one-step endpoint has the same public receipt for duplicate, suppressed
    // and new addresses. A browser conversion header would reveal membership.
    if (meta && name !== "waitlist_joined" && !res.headersSent) res.set("X-Fullshift-Conversion", JSON.stringify({ name, id }));
    // Marketing-only consent cannot create a first-party record. Meta deduplicates the stable ID.
    if (!ctx.analytics) {
      if (meta) background(forwardMeta(req, name, id, ctx.page));
      return;
    }
    const signupOutcome = name === "email_verified" || name === "waitlist_joined";
    const event = { ...ctx, id, name, at: signupOutcome && signup?.at ? signup.at : Date.now() };
    // Keep field completion, the labels and the place on the first-party record only. Never forward them.
    const stored: MeasurementEvent = { ...event, ...labels(internal, origin), ...placeFields(req, internal),
      ...(signupOutcome && typeof signup?.cityProvided === "boolean"
        ? { cityProvided: signup.cityProvided,
            ...(!internal && signup.reviewPermission === REVIEW_PERMISSION && stableKey && signup.at && eligibleReviewAd(ctx.tags)
              ? { reviewPermission: REVIEW_PERMISSION } : {}) } : {}) };
    background(createRow("outcome_" + id, stored).then(created => {
      if (!created || !vendors) return;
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
  const query = collection().where("at", ">=", from).where("at", "<=", now + MAX_EVENT_AGE).orderBy("at", "desc");
  const events: MeasurementEvent[] = [];
  let read = 0, size: number, truncated = false, page: FirebaseFirestore.QuerySnapshot | undefined;
  do {
    size = Math.min(REPORT_PAGE, MAX_REPORT_ROWS + 1 - read);
    page = await (page ? query.startAfter(page.docs[page.size - 1]) : query).limit(size).get();
    for (const doc of page.docs) {
      truncated = read === MAX_REPORT_ROWS || events.length >= MAX_REPORT_EVENTS;
      if (truncated) break;
      read++;
      events.push(...storedEvents(doc.data(), from, end));
    }
  } while (!truncated && page.size === size);
  return { events: await applyStaffClassifications(dbAdmin!, events), truncated };
}
