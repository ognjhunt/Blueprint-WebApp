/**
 * The link to a site's list of all its jobs (`/your-jobs/:token`, owner 2026-11-28), for a site without an account.
 *
 * It sits beside the job link (`captureUploadToken.ts`) with its own kind, and differs where it must:
 * - it names the POSTER, not a job: the keyed hash of the contact email the list was sent to (`posterEmailKey`), so one
 *   job's link never opens it. It is made only in answer to a press on a job page, and goes only to that job's email;
 * - it is sealed, not just signed: AES-256-GCM under a key derived from the server's secret for this kind alone, so the
 *   address bar, a log line or a forwarded copy shows an opaque string and no poster reference, and a changed byte fails;
 * - it lasts 30 days.
 *
 * Revocation (the rule): a list link is refused once it has expired, or when it was issued at or before the poster's
 * `sitePosterLists/{posterKey}.revokedBeforeIso` (Blueprint sets that field to revoke every list link of that address
 * at once, for example when a site says a link reached the wrong person). A new press then sends a new link. The jobs it
 * lists are read again on every request, so a withdrawn job leaves the list at once.
 */
import crypto from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { appOrigin } from "./appOrigin";

export const POSTER_JOBS_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
export const POSTER_LISTS_COLLECTION = "sitePosterLists";
const PREFIX = "yj1.";
const EMAIL_KEY = /^e1-[a-f0-9]{64}$/;

interface PosterJobsTokenPayload { k: "poster_jobs"; p: string; iat: number; exp: number }

function sealingKey(): Buffer {
  const secret = process.env.BLUEPRINT_POSTER_KEY_SECRET?.trim() || process.env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim()
    || process.env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim() || process.env.PIPELINE_SYNC_TOKEN?.trim();
  if (!secret && process.env.NODE_ENV === "production") throw new Error("Poster list signing secret is required");
  return crypto.createHash("sha256").update(`blueprint-poster-jobs-token.v1\n${secret || "blueprint-poster-key-dev-secret"}`).digest();
}

/** A sealed list link for one poster key, valid for 30 days from `nowSeconds`. */
export function createPosterJobsToken(posterKey: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  if (!EMAIL_KEY.test(posterKey)) throw new Error("poster_key_invalid");
  const payload: PosterJobsTokenPayload = { k: "poster_jobs", p: posterKey, iat: nowSeconds, exp: nowSeconds + POSTER_JOBS_TOKEN_TTL_SECONDS };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", sealingKey(), iv);
  const sealed = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return `${PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url")}`;
}

/** The poster key and issue time of a genuine, unexpired list link; null for anything else, without saying why. */
export function openPosterJobsToken(token: string, nowSeconds = Math.floor(Date.now() / 1000)): { posterKey: string; issuedAt: number } | null {
  const value = String(token || "");
  if (!value.startsWith(PREFIX) || value.length > 600) return null;
  try {
    const bytes = Buffer.from(value.slice(PREFIX.length), "base64url");
    if (bytes.length < 29) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", sealingKey(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8")) as PosterJobsTokenPayload;
    if (payload?.k !== "poster_jobs" || !EMAIL_KEY.test(String(payload.p)) || !Number.isFinite(payload.iat)
      || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return null;
    return { posterKey: payload.p, issuedAt: payload.iat };
  } catch {
    return null;
  }
}

/** The whole check: a genuine, unexpired link that was not revoked (`sitePosterLists/{posterKey}.revokedBeforeIso`). */
export async function verifyPosterJobsToken(token: string): Promise<{ posterKey: string } | null> {
  const opened = openPosterJobsToken(token);
  if (!opened || !db) return null;
  const revokedBefore = Date.parse(String((await db.collection(POSTER_LISTS_COLLECTION).doc(opened.posterKey).get()).data()?.revokedBeforeIso ?? ""));
  if (Number.isFinite(revokedBefore) && opened.issuedAt * 1000 <= revokedBefore) return null;
  return { posterKey: opened.posterKey };
}

/** The "Your jobs" email: one line and the list link, no job detail (`/:token/your-jobs`, and "Email me links to my jobs"). */
export const YOUR_JOBS_EMAIL_SUBJECT = "Your jobs on Blueprint";
export const YOUR_JOBS_EMAIL_LINE = "Here is the link to all your jobs on Blueprint. It opens them without a password for 30 days, so please don't forward it.";

/** The list page's address for a poster key. */
export function posterJobsUrlFor(posterKey: string): string {
  return `${appOrigin()}/your-jobs/${createPosterJobsToken(posterKey)}`;
}
