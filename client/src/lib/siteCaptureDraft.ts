import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import type { OfferJobType } from "./pilotOffers";
import { cleanJobDetails, composeJobDescription, type JobDetails } from "./jobDetails";
import { validSiteLocationParts, type SiteLocationParts } from "./placeParts";
import { parseRobotPreference } from "./robotPreference";
import { isIsoDate } from "./jobDates";
import type { RobotKind } from "./robotKinds";
import { readDurableSiteCaptureRecovery, writeDurableSiteCaptureRecovery, retireDurableSiteCaptureRecovery, durableSiteCaptureRecoveryKeys } from "./siteCaptureDurability";
/** Local recovery only; server authorization and saved submission remain authoritative. */
export const SITE_CAPTURE_DRAFT_VERSION = 1;
export const SITE_CAPTURE_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * The most a submission waiting to be sent again may hold: the description twice (`taskStatement`, `taskDescription`),
 * with room for every character of each written out by JSON, and the form's other fields. 16,000 for the 2,000-character
 * limit; it follows the limit (owner, 2026-11-30: 5,000 characters), so a description within the limit is always kept.
 */
export const SITE_CAPTURE_PENDING_BODY_MAX_CHARS = 4 * JOB_DESCRIPTION_MAX_LENGTH + 8_000;
/**
 * The store's own bound: a saved copy longer than this is never read back, so it is never written either. It holds the
 * draft's description and a submission waiting to be sent again, written out once more (25,000 for the 2,000-character
 * limit; it follows the limit).
 */
export const SITE_CAPTURE_RECOVERY_MAX_CHARS = SITE_CAPTURE_PENDING_BODY_MAX_CHARS + 2 * JOB_DESCRIPTION_MAX_LENGTH + 5_000;
export type SiteCaptureDraft = {
  task: string; location: string; email: string;
  /** Optional success criteria typed with the task. */
  successDefinition?: string;
  /** The job's optional start and end date under "Add details" (owner, 2026-12-08), YYYY-MM-DD each. */
  startDate?: string; endDate?: string;
  /** The four optional details under the box (owner, 2026-12-07), kept apart from the description's own words. */
  details?: JobDetails;
  /** The kind of job whose four questions the form shows (an `OfferJobType`, `jobDetailKinds.ts`), and whether the site picked it. */
  kind?: string; kindByHand?: boolean;
  /** The example whose starter filled the box (`jobExamples.ts`), so its hints come back with a restored draft. */
  example?: string;
  /** The kinds of robot the site picked under "Add details" (owner, 2026-12-01); absent is any kind. */
  robotKinds?: RobotKind[];
  /** Retained from older browser drafts; new intake no longer asks for it. */
  company?: string;
  /** Optional buying context. Empty answers never block a first assessment. */
  jobFrequency?: string;
  purchaseReadiness?: "" | "exploring" | "planning" | "ready_for_proposals" | "unsure";
  method: "phone" | "upload" | "description" | "visit"; region: "" | "us" | "non_us";
  regionManuallySet: boolean;
  /**
   * The label of the place (a chosen suggestion or "Use my location") whose country set `region`. A restored draft
   * keeps that country only while `location` still reads exactly this label: once the text is edited, it is asked.
   */
  regionFromPlace?: string;
  /** That place's structured city, state and country (`placeParts.ts`), kept and restored with `regionFromPlace` only. */
  placeParts?: SiteLocationParts;
  privateHandling?: boolean;
};
export type SiteCaptureRecovery = {
  version: 1; savedAt: number; requestId: string; retryToken: string;
  draft: SiteCaptureDraft;
  pending: null | { body: string; endpoint: "/api/inbound-request" | "/api/workspace/capture-start"; acknowledged: boolean };
};
export const emptySiteCaptureDraft = (): SiteCaptureDraft => ({
  task: "", location: "", email: "", method: "phone", region: "", regionManuallySet: false,
});
export function siteCaptureDraftKey(uid: string | null, authoring: string) {
  return `bp-site-capture:v1:${uid === null ? "anonymous" : `account:${encodeURIComponent(uid)}`}:${encodeURIComponent(authoring)}`;
}
export function newSiteCaptureRecovery(): SiteCaptureRecovery {
  return { version: 1, savedAt: Date.now(), requestId: `capture-${crypto.randomUUID()}`,
    retryToken: crypto.randomUUID(), draft: emptySiteCaptureDraft(), pending: null };
}
export function readSiteCaptureRecovery(key: string | null): SiteCaptureRecovery | null {
  if (!key || typeof window === "undefined") return null;
  try { return parsedSiteCaptureRecovery(window.localStorage.getItem(key)); } catch { return null; }
}
/** Saved bytes, checked as `readSiteCaptureRecovery` checks them: null when absent, past the store's bound, or invalid. */
function parsedSiteCaptureRecovery(raw: string | null): SiteCaptureRecovery | null {
  try {
    if (!raw || raw.length > SITE_CAPTURE_RECOVERY_MAX_CHARS) return null;
    return validSiteCaptureRecovery(JSON.parse(raw));
  } catch { return null; }
}
function validSiteCaptureRecovery(input: unknown): SiteCaptureRecovery | null {
  try {
    const value = input as SiteCaptureRecovery;
    const draft = value.draft;
    const now = Date.now();
    if (value.version !== 1 || !Number.isFinite(value.savedAt) || value.savedAt > now + 60000
      || now - value.savedAt >= SITE_CAPTURE_DRAFT_TTL_MS
      || !/^capture-[a-f0-9-]{36}$/.test(value.requestId) || !/^[a-f0-9-]{36}$/.test(value.retryToken)
      || (draft.privateHandling !== undefined && typeof draft.privateHandling !== "boolean")
      || (draft.company !== undefined && (typeof draft.company !== "string" || draft.company.length > 200))
      || (draft.jobFrequency !== undefined && (typeof draft.jobFrequency !== "string" || draft.jobFrequency.length > 120))
      || (draft.successDefinition !== undefined && (typeof draft.successDefinition !== "string" || draft.successDefinition.length > 1000))
      || (draft.startDate !== undefined && !isIsoDate(draft.startDate))
      || (draft.endDate !== undefined && !isIsoDate(draft.endDate))
      || (draft.details !== undefined && (typeof draft.details !== "object" || draft.details === null || Array.isArray(draft.details)))
      || (draft.kind !== undefined && (typeof draft.kind !== "string" || draft.kind.length > 40))
      || (draft.kindByHand !== undefined && typeof draft.kindByHand !== "boolean")
      || (draft.example !== undefined && (typeof draft.example !== "string" || draft.example.length > 40))
      || (draft.robotKinds !== undefined && parseRobotPreference(draft.robotKinds) === null)
      || (draft.regionFromPlace !== undefined && (typeof draft.regionFromPlace !== "string" || draft.regionFromPlace.length > 300))
      || (draft.placeParts !== undefined && !validSiteLocationParts(draft.placeParts))
      || (draft.purchaseReadiness !== undefined && !["", "exploring", "planning", "ready_for_proposals", "unsure"].includes(draft.purchaseReadiness))
      || !draft || !["phone", "upload", "description", "visit"].includes(draft.method)
      || !["", "us", "non_us"].includes(draft.region) || typeof draft.regionManuallySet !== "boolean"
      || !([[draft.location, 300], [draft.email, 320]] as const)
        .every(([field, limit]) => typeof field === "string" && field.length <= limit)
      // A draft keeps a description over the limit, within the store's own bound (stress test 2026-11-29, A-7, owner-approved):
      // the form says the limit under the box and sends nothing until it is within it, and a reload keeps what was typed.
      || typeof draft.task !== "string") return null;
    if (value.pending !== null) {
      const pending = value.pending;
      // A submission waiting to be sent again is never over the limit, counted as the form and the routes count it, trimmed
      // (`JOB_DESCRIPTION_MAX_LENGTH`; stress test 2026-11-29: 2,000 characters with a line break after them).
      if (composeJobDescription(draft.task, cleanJobDetails(draft.details), draft.kind as OfferJobType | undefined).length > JOB_DESCRIPTION_MAX_LENGTH) return null;
      if (!pending || typeof pending.body !== "string" || pending.body.length > SITE_CAPTURE_PENDING_BODY_MAX_CHARS
        || typeof pending.acknowledged !== "boolean"
        || !["/api/inbound-request", "/api/workspace/capture-start"].includes(pending.endpoint)) return null;
      const body = JSON.parse(pending.body);
      if (body.requestId !== value.requestId || body.retryToken !== value.retryToken
        || body.buyerType !== "site_operator" || body.taskStatement !== composeJobDescription(draft.task, cleanJobDetails(draft.details), draft.kind as OfferJobType | undefined)
        || body.siteLocation !== draft.location.trim() || body.captureRegion !== draft.region) return null;
      if ((body.siteTaskSpec?.jobFrequency ?? "") !== (draft.jobFrequency?.trim() ?? "")
        || (body.siteTaskSpec?.purchaseReadiness ?? "") !== (draft.purchaseReadiness ?? "")) return null;
    }
    return value;
  } catch { return null; }
}
export function writeSiteCaptureRecovery(key: string | null, value: SiteCaptureRecovery, options: { releasePendingBody?: string } = {}): boolean {
  if (!key || typeof window === "undefined") return false;
  try { return fencedSiteCaptureRecoveryWrite(key, value, options) !== null; } catch { return false; }
}
/**
 * The write behind `writeSiteCaptureRecovery`. It reads the stored bytes once and fences against that same copy, then
 * returns those bytes, the copy it checked them as, and the copy written in their place, or null when it refuses or the
 * write fails. Only reading the stored bytes can throw.
 */
type FencedSiteCaptureRecoveryWrite = { before: string | null; latest: SiteCaptureRecovery | null; written: string };
function fencedSiteCaptureRecoveryWrite(key: string, value: SiteCaptureRecovery, options: { releasePendingBody?: string }):
  FencedSiteCaptureRecoveryWrite | null {
  const raw = window.localStorage.getItem(key);
  try {
    // The bytes are read once: the copy checked below is parsed from them, not read from the store again.
    const latest = parsedSiteCaptureRecovery(raw);
    // An ordinary save never replaces invalid/expired bytes: only the reset on the next load does (hydration).
    if (raw !== null && !latest) return null;
    if (latest && (latest.requestId !== value.requestId || latest.retryToken !== value.retryToken)) return null;
    if (latest?.pending) {
      if (!value.pending) {
        if (options.releasePendingBody !== latest.pending.body || latest.pending.acknowledged) return null;
      } else {
        if (latest.pending.body !== value.pending.body) return null;
        // Only a matching workspace refusal can change the retry route.
        if (latest.pending.endpoint !== value.pending.endpoint && !(latest.pending.endpoint === "/api/workspace/capture-start"
          && value.pending.endpoint === "/api/inbound-request" && !latest.pending.acknowledged)) return null;
        value = { ...latest, savedAt: Math.max(latest.savedAt, value.savedAt), pending: { ...value.pending,
          acknowledged: latest.pending.acknowledged || value.pending.acknowledged } };
      }
    }
    const serialized = serializedSiteCaptureRecovery(value);
    // A copy the store could not read back is never written: the last one that fits stays.
    if (serialized.length > SITE_CAPTURE_RECOVERY_MAX_CHARS) return null;
    window.localStorage.setItem(key, serialized);
    return { before: raw, latest, written: serialized };
  } catch { return null; }
}

/**
 * The saved copy as it is written. Persist only the named recovery fields: no File objects or bearer URL can ride along
 * on a future caller's spread object.
 */
function serializedSiteCaptureRecovery(value: SiteCaptureRecovery): string {
  const { task, location, email, company, method, region, regionManuallySet, regionFromPlace, placeParts, privateHandling, jobFrequency, purchaseReadiness, successDefinition, startDate, endDate, robotKinds, details, example, kind, kindByHand } = value.draft;
  const keepsPlace = Boolean(regionFromPlace && region && !regionManuallySet);
  const parts = keepsPlace ? validSiteLocationParts(placeParts) : null;
  const robots = parseRobotPreference(robotKinds);
  return JSON.stringify({
    version: value.version, savedAt: value.savedAt, requestId: value.requestId, retryToken: value.retryToken,
    draft: { task, location, email, ...(company !== undefined ? { company } : {}), method, region, regionManuallySet,
      ...(keepsPlace ? { regionFromPlace } : {}), ...(parts ? { placeParts: parts } : {}), ...(privateHandling === true ? { privateHandling } : {}),
      ...(jobFrequency ? { jobFrequency } : {}), ...(purchaseReadiness ? { purchaseReadiness } : {}), ...(successDefinition ? { successDefinition } : {}),
      ...(isIsoDate(startDate) ? { startDate } : {}), ...(isIsoDate(endDate) ? { endDate } : {}),
      ...(robots?.length ? { robotKinds: robots } : {}), ...(cleanJobDetails(details) ? { details: cleanJobDetails(details)! } : {}),
      ...(example ? { example } : {}), ...(kind ? { kind } : {}), ...(kindByHand ? { kindByHand } : {}) },
    pending: value.pending ? { body: value.pending.body, endpoint: value.pending.endpoint, acknowledged: value.pending.acknowledged } : null,
  });
}

/** Whether a copy fits the store's own bound (`SITE_CAPTURE_RECOVERY_MAX_CHARS`), as it would be written. */
export function siteCaptureRecoveryFits(value: SiteCaptureRecovery): boolean {
  return serializedSiteCaptureRecovery(value).length <= SITE_CAPTURE_RECOVERY_MAX_CHARS;
}

/** Every UI write shares this origin/scoped lock; no network work belongs inside it. */
class SiteCaptureRecoveryError extends Error {}
export async function withSiteCaptureRecoveryLock<T>(key: string | null, action: () => T | Promise<T>): Promise<T> {
  if (!key || typeof navigator === "undefined" || !navigator.locks?.request) {
    throw new SiteCaptureRecoveryError("This browser cannot safely coordinate saved drafts. Use a supported browser with local storage enabled, or email hello@tryblueprint.io for help starting your job.");
  }
  try { return await navigator.locks.request(key, action); }
  catch (error) {
    if (error instanceof SiteCaptureRecoveryError) throw error;
    throw new SiteCaptureRecoveryError("This browser cannot safely save recovery details. No new job was submitted. Use a browser with local storage enabled, or your existing private job link.");
  }
}

/** Read authority and freeze atomically across tabs, before dispatching any request. */
export async function freezeSiteCaptureRecovery(key: string | null, candidate: SiteCaptureRecovery, isActive: () => boolean = () => true) {
  return withSiteCaptureRecoveryLock(key, async () => {
    if (!isActive()) throw new SiteCaptureRecoveryError("This account changed before submission. Reload to review the current draft.");
    if (!key) throw new SiteCaptureRecoveryError("Recovery scope unavailable");
    // Read bytes explicitly: a denied read must not be mistaken for an empty slot.
    const raw = window.localStorage.getItem(key);
    const latest = readSiteCaptureRecovery(key);
    if (raw !== null && !latest) throw new SiteCaptureRecoveryError("Saved recovery details could not be read. Reload this page to start again, or use your private job link.");
    if (latest?.pending) {
      await writeDurableSiteCaptureRecovery(key, latest);
      return { value: latest, adopted: true };
    }
    if (latest && (latest.requestId !== candidate.requestId || latest.retryToken !== candidate.retryToken)) {
      throw new SiteCaptureRecoveryError("This draft was changed in another tab. Reload this page and review the current draft before starting.");
    }
    if (!candidate.pending) throw new SiteCaptureRecoveryError("Submission snapshot missing");
    const value = { ...candidate, savedAt: Date.now(), requestId: latest?.requestId ?? candidate.requestId,
      retryToken: latest?.retryToken ?? candidate.retryToken };
    value.pending = { ...candidate.pending, body: JSON.stringify({ ...JSON.parse(candidate.pending.body),
      requestId: value.requestId, retryToken: value.retryToken }) };
    if (!await writeSiteCaptureRecoveryDurably(key, value)) throw new SiteCaptureRecoveryError("This browser cannot save recovery details. No job was submitted. Use a browser with local storage enabled.");
    return { value, adopted: false };
  });
}
export function forgetSiteCaptureRecovery(key: string | null): boolean {
  try { if (key) window.localStorage.removeItem(key); return true; } catch { return false; }
}

/** Call only while holding this scope's WebLock. Strict commit completes before dispatch. */
export async function writeSiteCaptureRecoveryDurably(key: string | null, value: SiteCaptureRecovery,
  options: { releasePendingBody?: string; replaceIdentity?: boolean } = {}): Promise<boolean> {
  if (!key) return false;
  // The stored bytes are read once, by the fenced write, and the canonical copy is parsed from what it wrote: the store
  // is not read back.
  const write = fencedSiteCaptureRecoveryWrite(key, value, options);
  if (!write) return false;
  const ahead = draftsAheadOfMirror.get(key);
  await mirrorFencedSiteCaptureRecoveryWrite(key, write, options.replaceIdentity);
  // Both stores hold this copy: no draft this page wrote is waiting for the mirror any more (`writeSiteCaptureDraft`).
  settleDraftsAheadOfMirror(key, ahead);
  return true;
}
/** The durable half of a fenced write: the mirror is given the copy written, or that write is rolled back and the error thrown. */
async function mirrorFencedSiteCaptureRecoveryWrite(key: string, { before, written }: FencedSiteCaptureRecoveryWrite,
  replaceIdentity?: boolean): Promise<void> {
  try {
    const canonical = parsedSiteCaptureRecovery(written);
    if (!canonical) throw new SiteCaptureRecoveryError("Saved recovery details could not be read.");
    await writeDurableSiteCaptureRecovery(key, canonical, replaceIdentity);
  }
  catch (error) {
    // Roll back only this exact attempted write; never erase a later authority.
    if (window.localStorage.getItem(key) === written) {
      if (before === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, before);
    }
    throw error;
  }
}
/**
 * The post form saves its draft on every letter, and the mirror's transaction was a large part of each save on a phone
 * (profile, 2026-12-13: about 0.1 s, and its transactions' own cost, of 0.7 s saving 313 letters at a phone's speed). So
 * a draft saved with no submission waiting (`writeSiteCaptureDraft`) writes this browser's copy with every letter, as
 * before, and the mirror once typing pauses (`mirrorSiteCaptureDraft`). A reload takes this browser's copy over a mirror
 * of the same identity whose draft lags it (`hydrateSiteCaptureRecovery`), but starts afresh when the mirror is past the
 * store's age limit and the copy is not: so the mirror is written at once whenever waiting would leave it more than this
 * far behind the copy.
 */
export const SITE_CAPTURE_MIRROR_LAG_MS = 60_000;
/**
 * Per scope, the drafts this page wrote since the mirror last held this browser's copy: the bytes before the first of
 * them (the copy the mirror holds), that copy's `savedAt`, and the bytes last written. A copy anyone else wrote in between
 * (another tab, a submission, a reset) ends them, and so does any write of both stores. Null once the mirror failed: the
 * next draft writes both stores at once, as every letter did before, so a browser that cannot keep the mirror says so
 * while the site types.
 */
type DraftsAheadOfMirror = { before: string; mirroredAt: number; written: string };
const draftsAheadOfMirror = new Map<string, DraftsAheadOfMirror | null>();
/**
 * Once a write has reached both stores, nothing is ahead of the mirror: cleared only if no other write changed the entry
 * while the mirror was busy. Every writer holds this scope's WebLock, so none can; a caller that did not would otherwise
 * lose a newer draft's place.
 */
function settleDraftsAheadOfMirror(key: string, found: DraftsAheadOfMirror | null | undefined) {
  if (draftsAheadOfMirror.get(key) === found) draftsAheadOfMirror.delete(key);
}
/**
 * An ordinary draft autosave: the same fenced write of this browser's copy as `writeSiteCaptureRecoveryDurably`, refused
 * (false) or failing (thrown) as it is, leaving the mirror to `mirrorSiteCaptureDraft` while it is less than
 * `SITE_CAPTURE_MIRROR_LAG_MS` behind. A copy with a submission waiting never waits: it is written to both stores here.
 * Call only while holding this scope's WebLock.
 */
export async function writeSiteCaptureDraft(key: string | null, value: SiteCaptureRecovery): Promise<boolean> {
  if (!key || value.pending) return writeSiteCaptureRecoveryDurably(key, value);
  const ahead = draftsAheadOfMirror.get(key);
  const write = fencedSiteCaptureRecoveryWrite(key, value, {});
  if (!write) return false;
  // Over this page's own last draft, the mirror still holds the copy from before the first of them. Over a copy anyone
  // else wrote, it holds that copy, or one that another tab's own drafts keep less than the same time behind it.
  const run = ahead && write.before === ahead.written ? ahead
    : ahead !== null && write.before !== null && write.latest
      ? { before: write.before, mirroredAt: write.latest.savedAt } : null;
  if (run && value.savedAt - run.mirroredAt < SITE_CAPTURE_MIRROR_LAG_MS) {
    draftsAheadOfMirror.set(key, { before: run.before, mirroredAt: run.mirroredAt, written: write.written });
    return true;
  }
  draftsAheadOfMirror.set(key, null);
  // A failure puts back the copy the mirror holds, before this page's drafts, as the pause's own failure does.
  await mirrorFencedSiteCaptureRecoveryWrite(key, run ? { ...write, before: run.before } : write);
  settleDraftsAheadOfMirror(key, null);
  return true;
}
/**
 * The pause after drafts `writeSiteCaptureDraft` kept from the mirror: the mirror is given this browser's copy as it is
 * now, read and checked here, never a copy kept from a letter, so a late call only repeats what the store holds (a
 * submission written since, another tab's draft) and brings back nothing cleared; the mirror's own fence still refuses a
 * tombstone or another identity. When it fails, this page's last draft, if it is still the copy, goes back to the copy
 * the mirror holds, as a failed write is rolled back, and the error is thrown. Call only while holding this scope's
 * WebLock.
 */
export async function mirrorSiteCaptureDraft(key: string | null): Promise<void> {
  const ahead = key ? draftsAheadOfMirror.get(key) : undefined;
  if (!key || !ahead) return;
  draftsAheadOfMirror.set(key, null);
  const raw = window.localStorage.getItem(key), latest = parsedSiteCaptureRecovery(raw);
  try { if (latest) await writeDurableSiteCaptureRecovery(key, latest); }
  catch (error) {
    if (raw === ahead.written && window.localStorage.getItem(key) === ahead.written) {
      window.localStorage.setItem(key, ahead.before);
    }
    throw error;
  }
  settleDraftsAheadOfMirror(key, null);
}
/**
 * Restore before mounting an editable form or generating a fresh identity. A saved copy that has expired, cannot be
 * read, or disagrees with its durable mirror is replaced by a fresh draft, never a reason to stop the form: the site is
 * not asked to clear its browser (owner, 2026-11-12). The server and the emailed private link remain the way back to a
 * job that was saved.
 */
export async function hydrateSiteCaptureRecovery(key: string | null, isActive: () => boolean = () => true): Promise<void> {
  await withSiteCaptureRecoveryLock(key, async () => {
    if (!key || !isActive()) return;
    const mirror = await readDurableSiteCaptureRecovery(key);
    if (!isActive()) return;
    if (mirror?.retired) {
      if (!forgetSiteCaptureRecovery(key)) throw new SiteCaptureRecoveryError("Device recovery could not be cleared.");
      if (!await writeSiteCaptureRecoveryDurably(key, newSiteCaptureRecovery(), {replaceIdentity: true})) throw new SiteCaptureRecoveryError("Device recovery could not be saved.");
      return;
    }
    const raw = window.localStorage.getItem(key), local = readSiteCaptureRecovery(key);
    const durable = mirror?.value ? validSiteCaptureRecovery(mirror.value) : null;
    const unusable = (raw !== null && !local) || (Boolean(mirror?.value) && !durable)
      || Boolean(local && durable && (local.requestId !== durable.requestId || local.retryToken !== durable.retryToken
        || (local.pending && durable.pending && local.pending.body !== durable.pending.body)));
    if (unusable) {
      // The same two-store reset a delayed writer is fenced from: tombstone, forget, then a fresh generation.
      if (!await resetSiteCaptureRecoveryDurably(key, newSiteCaptureRecovery())) throw new SiteCaptureRecoveryError("Device recovery could not be saved.");
      return;
    }
    let winner = local ?? durable;
    if (durable?.pending && (!local?.pending || durable.pending.acknowledged)) winner = durable;
    if (!winner) winner = newSiteCaptureRecovery();
    // Reconstruct the fast mirror using named fields; no signed URL is retained.
    if (!await writeSiteCaptureRecoveryDurably(key, winner)) throw new SiteCaptureRecoveryError("Device recovery could not be saved.");
  });
}
export async function resetSiteCaptureRecoveryDurably(key: string | null, fresh: SiteCaptureRecovery): Promise<boolean> {
  if (!key) return false;
  await retireDurableSiteCaptureRecovery(key);
  if (!forgetSiteCaptureRecovery(key)) return false;
  return writeSiteCaptureRecoveryDurably(key, fresh, {replaceIdentity: true});
}
/**
 * "Start a new job": replace a saved job's recovery with a fresh generation (call while holding this scope's WebLock).
 * The reset tombstones and forgets the saved job's copy before it writes the fresh one, so when that write fails the
 * previous recovery is written back: "Return to saved job" and a reload still find the saved job. Returns false when the
 * fresh generation was not saved; throws only when the previous recovery could not be kept either.
 */
export async function replaceSiteCaptureRecoveryDurably(key: string | null, previous: SiteCaptureRecovery,
  fresh: SiteCaptureRecovery): Promise<boolean> {
  if (!key) return false;
  try { if (await resetSiteCaptureRecoveryDurably(key, fresh)) return true; }
  catch { /* Whatever the reset reached is checked, and undone, below. */ }
  const local = readSiteCaptureRecovery(key), mirror = await readDurableSiteCaptureRecovery(key);
  if (local?.requestId === previous.requestId && !mirror?.retired && mirror?.value?.requestId === previous.requestId) return false;
  if (!forgetSiteCaptureRecovery(key) || !await writeSiteCaptureRecoveryDurably(key, previous, {replaceIdentity: true})) {
    throw new SiteCaptureRecoveryError("The saved job's recovery details could not be kept on this device.");
  }
  return false;
}
/**
 * The copies the form kept per check before 2026-12-17 (`<key>:<id>`, the id in a tab's history as `bpCheck`; owner,
 * "Remove the link"): each one this scope holds in either store is cleared, tombstone then forget, so no unposted words
 * stay behind where nothing can reach them. A copy holding a saved job is kept (its tab still shows it), and so is `keep`.
 * Never throws: a browser that cannot clear them still gets the form.
 */
export async function clearSiteCaptureCheckCopies(key: string, keep?: string): Promise<void> {
  const copy = (name: string | null): name is string => Boolean(name?.startsWith(`${key}:`)
    && /^[0-9a-f-]{36}$/.test(name.slice(key.length + 1)) && name !== keep);
  try {
    const keys = new Set((await durableSiteCaptureRecoveryKeys()).filter(copy));
    for (let index = 0; index < window.localStorage.length; index++) {
      const name = window.localStorage.key(index); if (copy(name)) keys.add(name);
    }
    for (const name of keys) await withSiteCaptureRecoveryLock(name, async () => {
      const raw = window.localStorage.getItem(name), mirror = await readDurableSiteCaptureRecovery(name);
      if (raw === null && (!mirror || (mirror.retired && !mirror.value))) return;
      if (readSiteCaptureRecovery(name)?.pending || mirror?.value?.pending) return;
      await retireDurableSiteCaptureRecovery(name);
      forgetSiteCaptureRecovery(name);
    });
  } catch { /* Left for the next visit. */ }
}
/** Tombstones fence delayed writers, across all authoring scopes for this account. */
export async function clearSiteCaptureRecoveryForAccount(uid: string): Promise<boolean> {
  const prefix = `bp-site-capture:v1:account:${encodeURIComponent(uid)}:`;
  try {
    const keys = new Set((await durableSiteCaptureRecoveryKeys()).filter(key => key.startsWith(prefix)));
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index); if (key?.startsWith(prefix)) keys.add(key);
    }
    let cleared = true;
    for (const key of keys) await withSiteCaptureRecoveryLock(key, async () => {
      await retireDurableSiteCaptureRecovery(key);
      if (!forgetSiteCaptureRecovery(key)) cleared = false;
    });
    return cleared;
  } catch { return false; }
}
