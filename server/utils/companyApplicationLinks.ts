/**
 * The two emailed links of a deployment company application (owner, 2026-12-02: make company approval faster, not
 * looser). Both are signed the way the repo signs every emailed link (`request-review-auth.ts`, `posterJobsToken.ts`):
 * HMAC-SHA256 under a key derived from the server's link secret for this purpose alone, each with its own `kind`, so
 * neither is ever accepted as the other or as any other link.
 *
 * - The owner's decision link ("Approve" or "Decline", in the owner's notice and reminders): bound to the application's
 *   record id, the decision it carries, and the application as it stood when the email was written (`applicationRevision`:
 *   its application date, its last change, its email and its website), for 14 days. Opening it decides nothing (email
 *   scanners follow links): its page (`routes/company-application.ts`) shows the application and one button, and only
 *   that button's POST decides, through `decideAccessApplication` as the approvals page does. An application no longer
 *   waiting, or changed since, is refused.
 * - The applicant's status link (in the receipt every application gets, and from the sign-in page's one box): bound to
 *   the record id only, for 30 days. It shows where the application stands; it decides nothing.
 */
import crypto from "node:crypto";
// The applicant's page (`client/src/pages/CompanyApplicationStatus.tsx`).
import { APPLICATION_STATUS_PATH } from "../../client/src/lib/companyApplicationStatus";
import { appOrigin } from "./appOrigin";

export const OWNER_DECISION_LINK_TTL_SECONDS = 14 * 24 * 60 * 60;
export const APPLICATION_STATUS_LINK_TTL_SECONDS = 30 * 24 * 60 * 60;
const RECORD_ID = /^[a-f0-9]{64}$/;
const REVISION = /^[a-f0-9]{32}$/;
/** The characters a link of either kind is made of: safe to place in a page's form action as is. */
export const COMPANY_APPLICATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{10,1200}\.[A-Za-z0-9_-]{43}$/;

export type OwnerDecision = "approved" | "declined";

interface OwnerDecisionPayload { kind: "company_application_decision"; c: string; d: OwnerDecision; r: string; exp: number }
interface ApplicationStatusPayload { kind: "company_application_status"; c: string; iat: number; exp: number }

function signingKey(): Buffer {
  const secret = process.env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim() || process.env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim()
    || process.env.PIPELINE_SYNC_TOKEN?.trim();
  if (!secret && process.env.NODE_ENV === "production") throw new Error("Company application link signing secret is required");
  return crypto.createHash("sha256").update(`blueprint-company-application-link.v1\n${secret || "blueprint-request-review-dev-secret"}`).digest();
}

const sign = (serialized: string) => crypto.createHmac("sha256", signingKey()).update(serialized).digest("base64url");

function seal(payload: object): string {
  const serialized = JSON.stringify(payload);
  return `${Buffer.from(serialized, "utf8").toString("base64url")}.${sign(serialized)}`;
}

function open(token: string): Record<string, unknown> | null {
  const value = String(token || "");
  if (!COMPANY_APPLICATION_TOKEN_PATTERN.test(value)) return null;
  try {
    const [encoded, signature] = value.split(".");
    const serialized = Buffer.from(encoded, "base64url").toString("utf8");
    const actual = Buffer.from(signature), expected = Buffer.from(sign(serialized));
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const payload = JSON.parse(serialized) as Record<string, unknown>;
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

/**
 * The application as it stood when a decision link was written: a digest of its application date, its last change, its
 * email and its website. A company that applies again, or changes its details, makes every earlier link stale.
 */
export function applicationRevision(record: { appliedAtIso?: unknown; updatedAtIso?: unknown; email?: unknown; website?: unknown }): string {
  const parts = [record.appliedAtIso, record.updatedAtIso, record.email, record.website ?? null]
    .map(value => (typeof value === "string" ? value : value === null || value === undefined ? null : String(value)));
  return crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
}

export function createOwnerDecisionToken(input: { recordId: string; decision: OwnerDecision; revision: string },
  nowSeconds = Math.floor(Date.now() / 1000)): string {
  if (!RECORD_ID.test(input.recordId) || !REVISION.test(input.revision)) throw new Error("owner_decision_link_invalid");
  const payload: OwnerDecisionPayload = { kind: "company_application_decision", c: input.recordId, d: input.decision,
    r: input.revision, exp: nowSeconds + OWNER_DECISION_LINK_TTL_SECONDS };
  return seal(payload);
}

/** A genuine, unexpired decision link's record id, decision and revision; null for anything else, without saying why. */
export function verifyOwnerDecisionToken(token: string, nowSeconds = Math.floor(Date.now() / 1000)):
  { recordId: string; decision: OwnerDecision; revision: string } | null {
  const payload = open(token);
  if (!payload || payload.kind !== "company_application_decision" || typeof payload.c !== "string" || !RECORD_ID.test(payload.c)
    || (payload.d !== "approved" && payload.d !== "declined") || typeof payload.r !== "string" || !REVISION.test(payload.r)
    || typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return null;
  return { recordId: payload.c, decision: payload.d, revision: payload.r };
}

export function createApplicationStatusToken(recordId: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  if (!RECORD_ID.test(recordId)) throw new Error("application_status_link_invalid");
  const payload: ApplicationStatusPayload = { kind: "company_application_status", c: recordId, iat: nowSeconds,
    exp: nowSeconds + APPLICATION_STATUS_LINK_TTL_SECONDS };
  return seal(payload);
}

/** A genuine, unexpired status link's record id; null for anything else, without saying why. */
export function verifyApplicationStatusToken(token: string, nowSeconds = Math.floor(Date.now() / 1000)): { recordId: string } | null {
  const payload = open(token);
  if (!payload || payload.kind !== "company_application_status" || typeof payload.c !== "string" || !RECORD_ID.test(payload.c)
    || typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return null;
  return { recordId: payload.c };
}

/** Where the owner's "Approve" and "Decline" links open: a page that decides nothing until its button is pressed. */
export const OWNER_DECISION_PATH = "/api/company-application/decide";

/** The owner's two one-press links for one application as it stands now. */
export function ownerDecisionUrls(recordId: string, record: Parameters<typeof applicationRevision>[0]): { approve: string; decline: string } {
  const revision = applicationRevision(record);
  const url = (decision: OwnerDecision) => `${appOrigin()}${OWNER_DECISION_PATH}/${createOwnerDecisionToken({ recordId, decision, revision })}`;
  return { approve: url("approved"), decline: url("declined") };
}

/** The applicant's private status link. */
export function applicationStatusUrl(recordId: string): string {
  return `${appOrigin()}${APPLICATION_STATUS_PATH}/${createApplicationStatusToken(recordId)}`;
}
