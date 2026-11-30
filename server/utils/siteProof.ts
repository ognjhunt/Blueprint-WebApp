/**
 * The press that shares a site's contact details needs the browser that opened the emailed link (owner, 2026-11-30;
 * finding I-2): "when the emailed link is opened, mark that browser as proven for the job, so the real site presses as
 * today and only the stranger's original link is refused".
 *
 * Why: the poster's proof is recorded per job (`poster_email_proof`, `sitePoster.ts`), and the start form hands the owner
 * link to the posting browser before any email is read. A stranger who typed a real site's address kept that link; once
 * the real site opened any emailed link to the job, the stranger's Accept gave a company the real site's address and
 * place. Now the status read of an owner link minted `via: "email"` (a signed claim, so it cannot be forged) sets a cookie
 * for the job and its current contact email (`siteProofCookieFor`), and Accept, "Request this deployment" and "Accept this
 * offer" refuse a browser without it (`siteProofHolds`), before anything is recorded.
 *
 * Typing the 6-digit code from that email on the job page sets the same marks (stress test S-2, owner-approved
 * 2026-11-30; `posterEmailCode.ts`), so the tab a job was posted from can press once the site has the email anywhere.
 *
 * Nothing else changes: a job proven by its signed-in account (`posterProvenByAccount`) and an internal test job press as
 * before, and a job with no record is left to the routes' own refusal. The cookie holds keyed hashes only (never the
 * address or the job id), and nothing here is logged.
 */
import { timingSafeEqual } from "node:crypto";
import type { CookieOptions, Request } from "express";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { parseCookies } from "../middleware/csrf";
import { posterProvenByAccount } from "./describedJob";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { addressProofCookieName, addressProofCookieValue, posterEmailKey, siteProofCookieName, siteProofCookieValue } from "./sitePoster";

/** Only the site's own API reads it; the pages never do. */
export const SITE_PROOF_COOKIE_PATH = "/api/site-task-brief";
export const SITE_PROOF_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

/** The cookie's options, as the CSRF cookie's (`csrf.ts`): HttpOnly, SameSite=Lax, Secure in production. */
export const siteProofCookieOptions = (): CookieOptions => ({ httpOnly: true, sameSite: "lax",
  secure: process.env.NODE_ENV === "production", path: SITE_PROOF_COOKIE_PATH, maxAge: SITE_PROOF_COOKIE_MAX_AGE_MS });

/** The cookie the status read of an emailed owner link sets, for this job and its contact email; null for no address. */
export function siteProofCookieFor(requestId: string, contactEmail: string): { name: string; value: string } | null {
  const value = siteProofCookieValue(requestId, posterEmailKey(contactEmail));
  return value ? { name: siteProofCookieName(requestId), value } : null;
}

const same = (a: string, b: string) => {
  const left = Buffer.from(a, "utf8"), right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Whether this press may go on: the browser holds the proof for this job and its current contact email, or the job needs
 * none (proven by its account, an internal test job), or there is no job to press on (the route refuses that as today).
 * A job whose address cannot be read is refused; a read that fails throws, and the route answers as for any failure.
 */
export async function siteProofHolds(req: Pick<Request, "headers">, requestId: string): Promise<boolean> {
  if (!db) return true;
  const snapshot = await db.collection("inboundRequests").doc(requestId).get();
  if (!snapshot.exists) return true;
  const record = snapshot.data() as Record<string, any>;
  if (isInternalTestJob(record) || posterProvenByAccount(record)) return true;
  const email = String(await decryptFieldValue(record.contact?.email ?? "") ?? "").trim();
  return browserHoldsSiteProof(req, requestId, email);
}

/** Whether this request's browser holds the job's mark for its current contact email (`email`, already read). */
export function browserHoldsSiteProof(req: Pick<Request, "headers">, requestId: string, email: string): boolean {
  const expected = siteProofCookieValue(requestId, posterEmailKey(email));
  const held = parseCookies(req.headers.cookie)[siteProofCookieName(requestId)];
  return Boolean(expected && typeof held === "string" && same(held, expected));
}

/**
 * The address mark (lead's review of B-1, 2026-11-30). An address proven on another of its jobs passes the limits kept for
 * one address (the 15-minute and daily posting limits, the daily first-email limit) only when the post comes from a browser
 * that opened a link emailed to that address: the status read of an emailed owner link sets it beside the job's own proof.
 * A stranger typing a proven address is held by those limits as before, so it cannot send the site email after email.
 */
export const ADDRESS_PROOF_COOKIE_PATH = "/api/inbound-request";
export const addressProofCookieOptions = (): CookieOptions => ({ ...siteProofCookieOptions(), path: ADDRESS_PROOF_COOKIE_PATH });

/** The address mark for this contact email; null for no address. */
export function addressProofCookieFor(contactEmail: string): { name: string; value: string } | null {
  const key = posterEmailKey(contactEmail);
  const value = addressProofCookieValue(key);
  return key && value ? { name: addressProofCookieName(key), value } : null;
}

/** Whether this request's browser holds the address mark for this email. */
export function addressProofHolds(req: Pick<Request, "headers">, email: string): boolean {
  const proof = addressProofCookieFor(email);
  const held = proof ? parseCookies(req.headers.cookie)[proof.name] : undefined;
  return Boolean(proof && typeof held === "string" && same(held, proof.value));
}
