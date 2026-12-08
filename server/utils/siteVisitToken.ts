/**
 * The signed one-press links in the day-after email "Did the visit happen?" (owner, 2026-12-08). The construction of
 * `jobOutcomeToken.ts` (base64url JSON payload, a dot, HMAC-SHA256, constant-time compare), with its own `kind`, so no other
 * signed link verifies here. A link names one visit (the job, the company, the visit's revision), one side and one answer,
 * and lapses after 30 days. A GET of it records nothing (email scanners follow links); its page's button does.
 */
import crypto from "node:crypto";

export const SITE_VISIT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
export type VisitSide = "site" | "company";
export type VisitAnswer = "yes" | "no";

export interface SiteVisitTokenPayload { kind: "site_visit_answer"; r: string; c: string; by: VisitSide; a: VisitAnswer; v: number; exp: number }

function secret() {
  const value = process.env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim() || process.env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim()
    || process.env.PIPELINE_SYNC_TOKEN?.trim();
  if (!value && process.env.NODE_ENV === "production") throw new Error("Capture and review signing secret is required");
  return value || "blueprint-request-review-dev-secret";
}
const sign = (serialized: string) => crypto.createHmac("sha256", secret()).update(serialized).digest("base64url");
const safeId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200 && !value.includes("/");
export const SITE_VISIT_TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function createSiteVisitToken(params: { requestId: string; companyId: string; by: VisitSide; answer: VisitAnswer; rev: number; nowMs?: number }): string {
  if (!safeId(params.requestId) || !safeId(params.companyId)) throw new Error("site_visit_token_ids_invalid");
  const payload: SiteVisitTokenPayload = { kind: "site_visit_answer", r: params.requestId, c: params.companyId, by: params.by, a: params.answer,
    v: params.rev, exp: Math.floor((params.nowMs ?? Date.now()) / 1000) + SITE_VISIT_TOKEN_TTL_SECONDS };
  const serialized = JSON.stringify(payload);
  return `${Buffer.from(serialized, "utf-8").toString("base64url")}.${sign(serialized)}`;
}

export function verifySiteVisitToken(token: string, nowMs = Date.now()): SiteVisitTokenPayload | null {
  try {
    const value = String(token || "");
    if (value.length > 2048 || !SITE_VISIT_TOKEN_PATTERN.test(value)) return null;
    const [encoded, signature] = value.split(".");
    const serialized = Buffer.from(encoded, "base64url").toString("utf-8");
    const actual = Buffer.from(signature, "utf-8"), expected = Buffer.from(sign(serialized), "utf-8");
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const payload = JSON.parse(serialized) as Partial<SiteVisitTokenPayload>;
    if (payload.kind !== "site_visit_answer" || !safeId(payload.r) || !safeId(payload.c) || (payload.by !== "site" && payload.by !== "company")
      || (payload.a !== "yes" && payload.a !== "no") || !Number.isInteger(payload.v) || typeof payload.exp !== "number"
      || !Number.isFinite(payload.exp) || payload.exp * 1000 <= nowMs) return null;
    return payload as SiteVisitTokenPayload;
  } catch { return null; }
}
