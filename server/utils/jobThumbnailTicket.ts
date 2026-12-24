/**
 * The address an approved company's browser loads a job's thumbnail from (`jobThumbnail.ts`). An `<img>` or a video
 * poster sends no sign-in token, so the address carries a short ticket bound to the job and the company, as the
 * company's video does (`companyClipUrl`). The route still checks, on every read, that the company may see jobs and
 * that the job is listed (`companyMediaRefusal`).
 */
import { createHash } from "node:crypto";
import { createSignedDownloadTicket, verifySignedDownloadTicket } from "./taskEvaluationResultDownloadTicket";

const TICKET_DOMAIN = "job-thumbnail-view.v1";
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const COMPANY_ID = /^[a-f0-9]{64}$/;

/**
 * A browser keeps a picture only while its address stays the same, so the ticket's time is rounded down to this step: the
 * address holds for five minutes and every ticket still lasts ten to fifteen.
 */
const TICKET_STEP_SECONDS = 5 * 60;
const ticketTime = (nowSeconds = Math.floor(Date.now() / 1000)) => Math.floor(nowSeconds / TICKET_STEP_SECONDS) * TICKET_STEP_SECONDS;

/** A job's picture without a ticket, naming the stored picture's version so a new picture gets a new address. */
export function thumbnailAddress(jobId: string, digest: string): string {
  return `/api/site-worlds/tasks/${encodeURIComponent(jobId)}/thumbnail?v=${digest.slice(0, 12)}`;
}

/** The ticket's address, keeping the picture's version from `address` (`thumbnailAddress`). Not signed: it grants nothing. */
function ticketed(jobId: string, query: URLSearchParams, address: string | null | undefined): string {
  const version = address ? new URLSearchParams(address.split("?")[1]).get("v") : null;
  if (version) query.set("v", version);
  return `/api/site-worlds/tasks/${encodeURIComponent(jobId)}/thumbnail?${query}`;
}

export function jobThumbnailViewUrl(jobId: string, companyId: string, address?: string | null, nowSeconds?: number): string | null {
  if (!JOB_ID.test(jobId) || !COMPANY_ID.test(companyId)) return null;
  const ticket = createSignedDownloadTicket([TICKET_DOMAIN, jobId, companyId], ticketTime(nowSeconds));
  if (!ticket) return null;
  const query = new URLSearchParams({ viewer: companyId, expires: String(ticket.expires), signature: ticket.signature });
  return ticketed(jobId, query, address);
}

export function verifyJobThumbnailTicket(jobId: string, companyId: string, expires: unknown, signature: unknown,
  nowSeconds?: number): boolean {
  if (!JOB_ID.test(jobId) || !COMPANY_ID.test(companyId)) return false;
  return Boolean(verifySignedDownloadTicket([TICKET_DOMAIN, jobId, companyId], expires, signature, nowSeconds));
}

/**
 * The same for the site's own account list ("Your jobs"): the site sees its own job's frame or render. The ticket is bound
 * to the job and to a hash of the account that owns it (never the account id itself in the address), and the route checks
 * on every read that this account still owns the job and that its video has not been withdrawn.
 */
const OWNER_TICKET_DOMAIN = "job-thumbnail-owner.v1";
export const jobThumbnailOwnerKey = (uid: string) => createHash("sha256").update(`job-thumbnail-owner:${uid}`).digest("hex");

export function jobThumbnailOwnerUrl(jobId: string, uid: string, address?: string | null, nowSeconds?: number): string | null {
  if (!JOB_ID.test(jobId) || !uid) return null;
  const owner = jobThumbnailOwnerKey(uid);
  const ticket = createSignedDownloadTicket([OWNER_TICKET_DOMAIN, jobId, owner], ticketTime(nowSeconds));
  if (!ticket) return null;
  const query = new URLSearchParams({ owner, expires: String(ticket.expires), signature: ticket.signature });
  return ticketed(jobId, query, address);
}

export function verifyJobThumbnailOwnerTicket(jobId: string, owner: string, expires: unknown, signature: unknown,
  nowSeconds?: number): boolean {
  if (!JOB_ID.test(jobId) || !COMPANY_ID.test(owner)) return false;
  return Boolean(verifySignedDownloadTicket([OWNER_TICKET_DOMAIN, jobId, owner], expires, signature, nowSeconds));
}
