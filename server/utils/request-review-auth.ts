import crypto from "node:crypto";

const REQUEST_REVIEW_COOKIE_NAME = "bp_request_review";

interface RequestReviewTokenPayload {
  kind: "request_review" | "site_claim";
  requestId: string;
  exp: number;
}

/** Claim links live longer than review links: they are the standing way back. */
const SITE_CLAIM_TTL_SECONDS = 60 * 60 * 24 * 30;

function getSecret() {
  const secret = (
    process.env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim() ||
    process.env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim() ||
    process.env.PIPELINE_SYNC_TOKEN?.trim()
  );
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("Capture and review signing secret is required");
  }
  return secret || "blueprint-request-review-dev-secret";
}

function toBase64Url(value: string) {
  return Buffer.from(value, "utf-8").toString("base64url");
}

function fromBase64Url(value: string) {
  return Buffer.from(value, "base64url").toString("utf-8");
}

function signPayload(serializedPayload: string) {
  return crypto.createHmac("sha256", getSecret()).update(serializedPayload).digest("base64url");
}

export interface AccountInvitationPayload {
  kind: "account_invitation";
  email: string;
  workspaceType: "site_operator" | "robot_team";
  sourceId: string;
  revision: string;
  exp: number;
}

/** How long an account invitation (an approved company's set-up link) works: 7 days, as its email says. */
export const ACCOUNT_INVITATION_TTL_SECONDS = 60 * 60 * 24 * 7;

/** A separate purpose prevents a review/claim link from authorizing signup. */
export function createAccountInvitationToken(
  invitation: Omit<AccountInvitationPayload, "kind" | "exp">,
  ttlSeconds = ACCOUNT_INVITATION_TTL_SECONDS,
) {
  const serialized = JSON.stringify({ ...invitation, kind: "account_invitation", exp: Math.floor(Date.now() / 1000) + ttlSeconds });
  return `${toBase64Url(serialized)}.${signPayload(serialized)}`;
}

export function verifyAccountInvitationToken(token: string): AccountInvitationPayload | null {
  return readAccountInvitationToken(token, 0);
}

/** How long after it lapses an invitation can still be used to ask for a new one (never to sign up). */
export const ACCOUNT_INVITATION_RENEWAL_SECONDS = 30 * 24 * 60 * 60;

/**
 * An invitation we made, lapsed up to `ACCOUNT_INVITATION_RENEWAL_SECONDS` ago: only for asking a new link for the
 * address it was made for, never for signing up (`verifyAccountInvitationToken` is that).
 */
export function readAccountInvitationForRenewal(token: string): AccountInvitationPayload | null {
  return readAccountInvitationToken(token, ACCOUNT_INVITATION_RENEWAL_SECONDS);
}

function readAccountInvitationToken(token: string, graceSeconds: number): AccountInvitationPayload | null {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const serialized = fromBase64Url(parts[0]);
    const actual = Buffer.from(parts[1]), expected = Buffer.from(signPayload(serialized));
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const payload = JSON.parse(serialized) as AccountInvitationPayload;
    if (payload.kind !== "account_invitation" || !Number.isFinite(payload.exp) || (payload.exp + graceSeconds) * 1000 <= Date.now()
      || !["site_operator", "robot_team"].includes(payload.workspaceType)
      || typeof payload.email !== "string" || !payload.email.includes("@")
      || typeof payload.sourceId !== "string" || !payload.sourceId || payload.sourceId.includes("/")
      || typeof payload.revision !== "string" || !payload.revision) return null;
    return payload;
  } catch { return null; }
}

/**
 * A deployment company's emailed sign-in link: single use (the `jti` is spent on redemption, `companySignInLink.ts`),
 * and bound to its approved access record (`sourceId`, `revision`). Its own `kind`, so it is never accepted as an
 * invitation, a review link or a claim link, and none of those is accepted as it. Asked for on the sign-in page it lasts
 * 15 minutes; in a new-job email it names the job (`job`) and lasts a week (owner, 2026-11-23: no sign-in step between
 * a job email and the job).
 */
export interface AccountSignInPayload {
  kind: "account_sign_in";
  email: string;
  sourceId: string;
  revision: string;
  /** The job a new-job email's link opens, as a request id. */
  job?: string;
  jti: string;
  exp: number;
}
export const ACCOUNT_SIGN_IN_TTL_SECONDS = 15 * 60;
/** A new-job email's sign-in link: one week, so it still works when the email is read days later. */
export const JOB_EMAIL_SIGN_IN_TTL_SECONDS = 7 * 24 * 60 * 60;
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

export function createAccountSignInToken(link: Omit<AccountSignInPayload, "kind" | "exp" | "jti">,
  ttlSeconds = ACCOUNT_SIGN_IN_TTL_SECONDS) {
  if (link.job !== undefined && !JOB_ID.test(link.job)) throw new Error("account_sign_in_job_invalid");
  const serialized = JSON.stringify({ ...link, kind: "account_sign_in", jti: crypto.randomBytes(16).toString("hex"),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds });
  return `${toBase64Url(serialized)}.${signPayload(serialized)}`;
}

export function verifyAccountSignInToken(token: string): AccountSignInPayload | null {
  return readAccountSignInToken(token, 0);
}

/**
 * How long after its own expiry a sign-in link still names the address a new one goes to (C-3, X-21, owner-approved
 * 2026-11-30): "Email me a new sign-in link" on a used or expired link. It signs nobody in.
 */
export const ACCOUNT_SIGN_IN_RENEWAL_SECONDS = 30 * 24 * 60 * 60;

/**
 * A sign-in link we made, used or not and expired up to `ACCOUNT_SIGN_IN_RENEWAL_SECONDS` ago: only for asking a new one
 * for the address it was made for, never for signing in (`verifyAccountSignInToken` is that).
 */
export function readAccountSignInTokenForRenewal(token: string): AccountSignInPayload | null {
  return readAccountSignInToken(token, ACCOUNT_SIGN_IN_RENEWAL_SECONDS);
}

function readAccountSignInToken(token: string, graceSeconds: number): AccountSignInPayload | null {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const serialized = fromBase64Url(parts[0]);
    const actual = Buffer.from(parts[1]), expected = Buffer.from(signPayload(serialized));
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const payload = JSON.parse(serialized) as AccountSignInPayload;
    if (payload.kind !== "account_sign_in" || !Number.isFinite(payload.exp) || (payload.exp + graceSeconds) * 1000 <= Date.now()
      || typeof payload.email !== "string" || !payload.email.includes("@")
      || typeof payload.sourceId !== "string" || !/^[a-f0-9]{64}$/.test(payload.sourceId)
      || typeof payload.revision !== "string" || !payload.revision
      || (payload.job !== undefined && (typeof payload.job !== "string" || !JOB_ID.test(payload.job)))
      || typeof payload.jti !== "string" || !/^[a-f0-9]{32}$/.test(payload.jti)) return null;
    return payload;
  } catch { return null; }
}

export function createRequestReviewToken(requestId: string, ttlSeconds = 60 * 60 * 24 * 14) {
  const payload: RequestReviewTokenPayload = {
    kind: "request_review",
    requestId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const serialized = JSON.stringify(payload);
  return `${toBase64Url(serialized)}.${signPayload(serialized)}`;
}

export function createSiteClaimToken(requestId: string, ttlSeconds = SITE_CLAIM_TTL_SECONDS) {
  const payload: RequestReviewTokenPayload = {
    kind: "site_claim",
    requestId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const serialized = JSON.stringify(payload);
  return `${toBase64Url(serialized)}.${signPayload(serialized)}`;
}

export function verifySiteClaimToken(token: string) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) {
    return null;
  }

  try {
    const serializedPayload = fromBase64Url(encodedPayload);
    const expectedSignature = signPayload(serializedPayload);
    const actual = Buffer.from(signature);
    const expected = Buffer.from(expectedSignature);

    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      return null;
    }

    const payload = JSON.parse(serializedPayload) as RequestReviewTokenPayload;
    if (payload.kind !== "site_claim" || !Number.isFinite(payload.exp) || payload.exp * 1000 <= Date.now()
      || typeof payload.requestId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(payload.requestId)) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function verifyRequestReviewToken(token: string, requestId: string) {
  const [encodedPayload, signature] = String(token || "").split(".");
  if (!encodedPayload || !signature) {
    return null;
  }

  try {
    const serializedPayload = fromBase64Url(encodedPayload);
    const expectedSignature = signPayload(serializedPayload);
    const actual = Buffer.from(signature);
    const expected = Buffer.from(expectedSignature);

    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      return null;
    }

    const payload = JSON.parse(serializedPayload) as RequestReviewTokenPayload;
    if (
      payload.kind !== "request_review" ||
      payload.requestId !== requestId ||
      payload.exp * 1000 <= Date.now()
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function getRequestReviewCookieName() {
  return REQUEST_REVIEW_COOKIE_NAME;
}
