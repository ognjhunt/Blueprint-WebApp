/**
 * The 6-digit code in the job's link email (stress test S-2, owner-approved 2026-11-30).
 *
 * The posting tab could not prove the poster itself: the site had to find the email and open its link, and a link opened
 * on a phone proved the job but left the laptop it posted from unable to press Accept. Now the job's link email (the first
 * one, "Send it again", the reminder) also carries a code, and the job page takes it in one field
 * (`POST /api/site-task-brief/:token/email-code`). A correct code proves the poster exactly as opening the emailed link
 * does: `poster_email_proof` for the job's address (`sitePoster.recordPosterEmailProof`'s fields), and the same per-job and
 * per-address browser marks the status read sets for an emailed link (`siteProof.ts`).
 *
 * - Stored only as a keyed hash of the job, the address it went to and the code (`posterEmailCodeHash`), with its end:
 *   `poster_email_codes`, at most five, newest last. A changed address makes every earlier code fail.
 * - Single use: a correct code is taken off the job in the same transaction that records the proof.
 * - It ends with the link it came with, or 24 hours after it was made, whichever is sooner (a link lasts seven days).
 * - Five wrong tries per job per hour (`poster_email_code_tries`); then every try, right or wrong, is refused for the rest
 *   of that hour with "Too many tries. Use the link in the email, or try again in an hour."
 * Nothing here logs a code or an address.
 */
import { randomInt } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { CAPTURE_UPLOAD_TOKEN_TTL_SECONDS } from "./captureUploadToken";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { POSTER_EMAIL_KEY_FIELD, POSTER_EMAIL_PROOF_FIELD, posterEmailCodeHash, posterEmailKey } from "./sitePoster";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

export const POSTER_EMAIL_CODES_FIELD = "poster_email_codes";
export const POSTER_EMAIL_CODE_TRIES_FIELD = "poster_email_code_tries";
export const POSTER_EMAIL_CODE_TTL_MS = Math.min(24 * 60 * 60 * 1000, CAPTURE_UPLOAD_TOKEN_TTL_SECONDS * 1000);
export const POSTER_EMAIL_CODES_KEPT = 5;
export const POSTER_EMAIL_CODE_MAX_WRONG = 5;
export const POSTER_EMAIL_CODE_WINDOW_MS = 60 * 60 * 1000;

type Data = Record<string, any>;
export type PosterEmailCodeEntry = { h: string; exp_ms: number };

/** A fresh code: six digits, uniformly drawn. */
export function newPosterEmailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** The stored entry for a code sent now to `email`, or null for no address. */
export function posterEmailCodeEntry(requestId: string, email: string, code: string, nowMs = Date.now()): PosterEmailCodeEntry | null {
  const key = posterEmailKey(email);
  return key ? { h: posterEmailCodeHash(requestId, key, code), exp_ms: nowMs + POSTER_EMAIL_CODE_TTL_MS } : null;
}

/** The job's codes with `entry` added: ended ones dropped, at most `POSTER_EMAIL_CODES_KEPT`, newest last. */
export function withPosterEmailCode(stored: unknown, entry: PosterEmailCodeEntry, nowMs = Date.now()): PosterEmailCodeEntry[] {
  const kept = (Array.isArray(stored) ? stored : []).filter((row): row is PosterEmailCodeEntry => Boolean(row)
    && typeof row.h === "string" && typeof row.exp_ms === "number" && row.exp_ms > nowMs);
  return [...kept, entry].slice(-POSTER_EMAIL_CODES_KEPT);
}

/** Whether this job's link email carries a code: a site's job, not a test, not withdrawn. */
export function jobTakesPosterCode(record: Data | undefined): boolean {
  return Boolean(record) && record!.request?.buyerType === "site_operator" && !isInternalTestJob(record)
    && !record!.capture_withdrawal && !projectWebsiteCaptureRights(record).consent_revoked;
}

/**
 * Make a code for the job's next link email to `email` and store its hash, in its own transaction. Null when the job takes
 * none (or its address is not `email` any more): the email then goes without one.
 */
export async function issuePosterEmailCode(requestId: string, email: string, nowMs = Date.now()): Promise<string | null> {
  if (!db) return null;
  const ref = db.collection("inboundRequests").doc(requestId);
  const code = newPosterEmailCode();
  const entry = posterEmailCodeEntry(requestId, email, code, nowMs);
  if (!entry) return null;
  return db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!jobTakesPosterCode(record)) return null;
    const current = String(await decryptFieldValue(record!.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();
    if (current !== email.trim().toLowerCase()) return null;
    tx.set(ref, { [POSTER_EMAIL_CODES_FIELD]: withPosterEmailCode(record![POSTER_EMAIL_CODES_FIELD], entry, nowMs) }, { merge: true });
    return code;
  });
}

export type PosterCodeResult = { ok: true; email: string; firstProof: boolean } | { ok: false; reason: "wrong" | "too_many" | "not_here" };

/**
 * A code typed on the job page. Correct, unused and not ended: it is taken off the job, and the poster's address is proven
 * on the job (the fields `recordPosterEmailProof` writes) in the same transaction; the caller marks the browser. Wrong: one
 * more wrong try this hour; the fifth locks the job's codes for the rest of the hour.
 */
export async function confirmPosterEmailCode(requestId: string, typed: string, nowMs = Date.now()): Promise<PosterCodeResult> {
  if (!db) throw new Error("poster_code_store_unavailable");
  const ref = db.collection("inboundRequests").doc(requestId);
  const code = String(typed ?? "").replace(/[\s-]/g, "");
  return db.runTransaction(async (tx): Promise<PosterCodeResult> => {
    const record = (await tx.get(ref)).data();
    if (!jobTakesPosterCode(record)) return { ok: false, reason: "not_here" };
    const tries = record![POSTER_EMAIL_CODE_TRIES_FIELD];
    const windowOpen = typeof tries?.window_start_ms === "number" && nowMs - tries.window_start_ms < POSTER_EMAIL_CODE_WINDOW_MS;
    const wrong = windowOpen ? Number(tries.wrong) || 0 : 0;
    if (wrong >= POSTER_EMAIL_CODE_MAX_WRONG) return { ok: false, reason: "too_many" };
    const email = String(await decryptFieldValue(record!.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();
    const key = posterEmailKey(email);
    const codes: PosterEmailCodeEntry[] = Array.isArray(record![POSTER_EMAIL_CODES_FIELD]) ? record![POSTER_EMAIL_CODES_FIELD] : [];
    const hash = key && /^\d{6}$/.test(code) ? posterEmailCodeHash(requestId, key, code) : null;
    const match = hash ? codes.find(row => row && row.h === hash && typeof row.exp_ms === "number" && row.exp_ms > nowMs) : undefined;
    if (!match || !key) {
      const count = wrong + 1;
      tx.set(ref, { [POSTER_EMAIL_CODE_TRIES_FIELD]: { window_start_ms: windowOpen ? tries.window_start_ms : nowMs, wrong: count } },
        { merge: true });
      return { ok: false, reason: count >= POSTER_EMAIL_CODE_MAX_WRONG ? "too_many" : "wrong" };
    }
    const firstProof = !record![POSTER_EMAIL_PROOF_FIELD];
    const alreadyProven = record![POSTER_EMAIL_PROOF_FIELD]?.key === key && record![POSTER_EMAIL_KEY_FIELD] === key;
    tx.set(ref, {
      [POSTER_EMAIL_CODES_FIELD]: codes.filter(row => row !== match && row?.exp_ms > nowMs),
      ...(alreadyProven ? {} : { [POSTER_EMAIL_KEY_FIELD]: key, [POSTER_EMAIL_PROOF_FIELD]: { key, proven_at_iso: new Date(nowMs).toISOString() } }),
    }, { merge: true });
    return { ok: true, email, firstProof };
  });
}
