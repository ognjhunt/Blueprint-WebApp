import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import type { AgentProvider } from "./types";

/**
 * One closed set of reasons a provider call failed, for the Anthropic and
 * OpenAI SDK error objects and the adapters' own typed stop failures.
 *
 * Of these classes only `no_funds` moves a call to another provider; an
 * outage (`providerOutageOf`, below) is the only other reason. Everything here is
 * read from typed fields (HTTP status, `error.type`, `error.code` or
 * `error.details.error_code`), with ONE exception below; both providers say
 * their messages can change. A shape the documentation does not settle is not
 * `no_funds` (for example a "credit balance is too low" message, until a paid
 * run records what it returns); it falls to the class its status gives. The
 * table is the same in the website and the Pipeline.
 *
 * The caller names the provider the call went to. Anthropic's rows apply only
 * to `anthropic_agent_sdk` and OpenAI's only to `openai_responses`: another
 * company reached through the `openai` SDK (DeepSeek, Z.ai) is never reported
 * as out of funds, because no documented row for it exists here.
 *
 * Sources, 2026-11-13:
 * - Anthropic: SDK 1.8.0 types (`ErrorType`, `EnforcedSpendLimitReachedError`,
 *   `RampLimitExceededError`) and the live Errors and Rate limits pages.
 *   402 `billing_error` is a billing or payment problem. 429 with
 *   `enforced_spend_limit_reached` is the tier's monthly spend cap: no
 *   `retry-after`, and it keeps failing until the next month or a tier change.
 *   A spend limit the organization sets itself is a 400
 *   `invalid_request_error` told apart only by its message: the one
 *   message-based row. It matches only when the message STARTS WITH one of the
 *   two documented texts, so a change of wording can only fail to switch.
 * - OpenAI: SDK 6.49.0 `APIError` (`status`, `code`, `type`) and the live
 *   Error codes page: 429 with code `insufficient_quota`, `credit_balance_exhausted`,
 *   `organization_spend_limit_exceeded`, `project_spend_limit_exceeded` or
 *   `organization_usage_limit_exceeded`, or with type `insufficient_quota`.
 *   429 `slow_down` and a plain rate limit are not funds.
 */
export type ProviderErrorClass =
  | "no_funds"
  | "rate_limited"
  | "overloaded"
  | "refused"
  | "bad_request"
  | "auth"
  | "other";

export type ProviderErrorClassification = {
  error_class: ProviderErrorClass;
  /** The provider the call was made to, as the caller said. */
  provider: AgentProvider | null;
  sdk: "anthropic" | "openai" | "adapter" | "unknown";
  status: number | null;
  type: string | null;
  code: string | null;
};

/** A provider declined to answer (Anthropic `stop_reason: "refusal"`). */
export class ProviderRefusalError extends Error {
  readonly provider_stop_reason = "refusal" as const;
  constructor(
    readonly category: string | null,
    readonly responseId: string | null,
  ) {
    super("provider_refused");
    this.name = "ProviderRefusalError";
  }
}

/** The turn ended with a stop reason the adapter does not accept, or none. */
export class ProviderUnexpectedStopError extends Error {
  constructor(
    readonly stopReason: string | null,
    readonly responseId: string | null,
  ) {
    super("provider_unexpected_stop_reason");
    this.name = "ProviderUnexpectedStopError";
  }
}

/** The answer was cut off at the output ceiling (`stop_reason: "max_tokens"`). */
export class ProviderOutputTruncatedError extends Error {
  readonly provider_stop_reason = "max_tokens" as const;
  constructor(readonly responseId: string | null) {
    super("provider_output_truncated");
    this.name = "ProviderOutputTruncatedError";
  }
}

const ANTHROPIC_NO_FUNDS_ERROR_CODES = new Set(["enforced_spend_limit_reached"]);
/** The documented openings of the 400 for an organization's or a workspace's own spend limit (Rate limits page). */
export const ANTHROPIC_OWN_SPEND_LIMIT_MESSAGE_PREFIXES = [
  "You have reached your specified API usage limits",
  "You have reached your specified workspace API usage limits",
] as const;
const OPENAI_NO_FUNDS_CODES = new Set([
  "insufficient_quota",
  "credit_balance_exhausted",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
]);

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function byStatus(status: number | null): ProviderErrorClass {
  if (status === null) return "other";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limited";
  if (status === 529 || status === 503) return "overloaded";
  if (status >= 400 && status < 500 && status !== 408 && status !== 409) return "bad_request";
  return "other";
}

function classifyAnthropic(error: InstanceType<typeof Anthropic.APIError>, provider: AgentProvider | null): ProviderErrorClassification {
  const status = typeof error.status === "number" ? error.status : null;
  // `type` and `errorCode` are typed fields from SDK 1.x; the body is read as
  // well so the classification does not depend on which release produced it.
  const body = record(record(error.error)?.error);
  const type = text((error as { type?: unknown }).type) ?? text(body?.type);
  const code = text((error as { errorCode?: unknown }).errorCode) ?? text(record(body?.details)?.error_code);
  const result = (error_class: ProviderErrorClass): ProviderErrorClassification =>
    ({ error_class, provider, sdk: "anthropic", status, type, code });
  // Anthropic's out-of-funds rows describe Anthropic's own API only.
  const funds = provider === "anthropic_agent_sdk";

  if (funds && (status === 402 || type === "billing_error")) return result("no_funds");
  // HTTP 429 only: a stream error event (no status) or another status carrying
  // the same code is not this documented shape.
  if (funds && status === 429 && code && ANTHROPIC_NO_FUNDS_ERROR_CODES.has(code)) {
    return result("no_funds");
  }
  const message = text((error as { apiMessage?: unknown }).apiMessage) ?? text(body?.message);
  if (funds && status === 400 && type === "invalid_request_error" && message
    && ANTHROPIC_OWN_SPEND_LIMIT_MESSAGE_PREFIXES.some(prefix => message.startsWith(prefix))) {
    return result("no_funds");
  }
  if (type === "overloaded_error") return result("overloaded");
  if (type === "rate_limit_error") return result("rate_limited");
  if (type === "authentication_error" || type === "permission_error") return result("auth");
  if (status === null && (type === "invalid_request_error" || type === "not_found_error")) {
    return result("bad_request");
  }
  return result(byStatus(status));
}

function classifyOpenAI(error: InstanceType<typeof OpenAI.APIError>, provider: AgentProvider | null): ProviderErrorClassification {
  const status = typeof error.status === "number" ? error.status : null;
  const type = text(error.type);
  const code = text(error.code);
  const result = (error_class: ProviderErrorClass): ProviderErrorClassification =>
    ({ error_class, provider, sdk: "openai", status, type, code });
  // Other companies reached through the same SDK (another base URL) have no
  // documented out-of-funds row here, so none of theirs is ever no_funds.
  const funds = provider === "openai_responses";

  if (funds && status === 429 && ((code && OPENAI_NO_FUNDS_CODES.has(code)) || type === "insufficient_quota")) {
    return result("no_funds");
  }
  if (status === 503 && code === "server_is_overloaded") return result("overloaded");
  return result(byStatus(status));
}

// A module replaced in a test may not carry the SDK's error classes.
function isInstance(error: unknown, errorClass: unknown): boolean {
  return typeof errorClass === "function" && error instanceof (errorClass as new (...args: never[]) => unknown);
}

/**
 * A wrapped error is classified through its `cause` chain: the first link that
 * is a typed adapter or SDK error decides. Nothing is read from log text.
 */
export function classifyProviderError(error: unknown, provider: AgentProvider | null): ProviderErrorClassification {
  let link: unknown = error;
  for (let depth = 0; depth < 8 && link && typeof link === "object"; depth += 1) {
    const classified = classifyOne(link, provider);
    if (classified) return classified;
    link = (link as { cause?: unknown }).cause;
  }
  return { error_class: "other", provider, sdk: "unknown", status: null, type: null, code: null };
}

/**
 * Why a call failed when the provider itself was down, or null for any other
 * failure. Kept apart from the error classes above, which are the same in the
 * website and the Pipeline: this only decides whether a run may move to the
 * next provider (runtime.ts, `executeTask`).
 *
 * - "server_error": the provider answered with a 5xx status (an overload
 *   included), or Anthropic's stream reported its own overload or API error.
 * - "timeout": no answer in time (the SDKs' connection timeout, or a 408).
 * - "connection": the connection failed or dropped before an answer.
 *
 * Never a 4xx (a request the provider refused as invalid, unauthorised, rate
 * limited or out of funds), a refusal, a truncated answer or an error that is
 * not the SDKs' own. Read from typed fields and SDK classes only.
 */
export type ProviderOutage = "server_error" | "timeout" | "connection";

export function providerOutageOf(error: unknown): ProviderOutage | null {
  let link: unknown = error;
  for (let depth = 0; depth < 8 && link && typeof link === "object"; depth += 1) {
    if (link instanceof ProviderRefusalError || link instanceof ProviderOutputTruncatedError
      || link instanceof ProviderUnexpectedStopError) return null;
    // A timeout is a connection error to both SDKs, so it is asked first.
    if (isInstance(link, OpenAI?.APIConnectionTimeoutError) || isInstance(link, Anthropic?.APIConnectionTimeoutError)) return "timeout";
    if (isInstance(link, OpenAI?.APIConnectionError) || isInstance(link, Anthropic?.APIConnectionError)) return "connection";
    if (isInstance(link, OpenAI?.APIError) || isInstance(link, Anthropic?.APIError)) {
      const status = typeof (link as { status?: unknown }).status === "number" ? (link as { status: number }).status : null;
      if (status !== null) return status >= 500 ? "server_error" : status === 408 ? "timeout" : null;
      const body = record(record((link as { error?: unknown }).error)?.error);
      const type = text((link as { type?: unknown }).type) ?? text(body?.type);
      return type === "overloaded_error" || type === "api_error" ? "server_error" : null;
    }
    link = (link as { cause?: unknown }).cause;
  }
  return null;
}

function classifyOne(error: unknown, provider: AgentProvider | null): ProviderErrorClassification | null {
  if (error instanceof ProviderRefusalError) {
    return { error_class: "refused", provider, sdk: "adapter", status: null, type: "refusal", code: error.category };
  }
  if (error instanceof ProviderOutputTruncatedError) {
    return { error_class: "other", provider, sdk: "adapter", status: null, type: "max_tokens", code: null };
  }
  if (error instanceof ProviderUnexpectedStopError) {
    return { error_class: "other", provider, sdk: "adapter", status: null, type: "unexpected_stop_reason", code: error.stopReason };
  }
  if (isInstance(error, Anthropic?.APIError)) return classifyAnthropic(error as InstanceType<typeof Anthropic.APIError>, provider);
  if (isInstance(error, OpenAI?.APIError)) return classifyOpenAI(error as InstanceType<typeof OpenAI.APIError>, provider);
  return null;
}
